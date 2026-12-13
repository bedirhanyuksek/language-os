"""Gate local MP3 candidates on a fresh, unprompted, offline Whisper transcript."""
import argparse
import hashlib
import json
from pathlib import Path
import re
import subprocess
import unicodedata

import numpy as np
from faster_whisper import WhisperModel


def sha256(path):
    with path.open("rb") as file:
        return hashlib.file_digest(file, "sha256").hexdigest()


def words(text, language):
    text = unicodedata.normalize("NFC", text.casefold()).replace("’", "'")
    if language == "ru":
        text = text.replace("ё", "е")
    return re.findall(r"[^\W_]+(?:'[^\W_]+)*", text, flags=re.UNICODE)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path)
    parser.add_argument("--whisper", type=Path, required=True)
    args = parser.parse_args()
    directory = args.directory
    model_hash = sha256(args.whisper / "model.bin")
    model = WhisperModel(str(args.whisper), device="cpu", compute_type="int8", cpu_threads=4, local_files_only=True)
    report = directory / "curriculum-tts-asr.json"
    previous = json.loads(report.read_text()) if report.exists() else {}
    checked = previous.get("items", {}) if previous.get("modelSha256") == model_hash and previous.get("format") == 1 else {}
    items = json.loads((directory / "curriculum-tts-report.json").read_text())["items"]

    for item in items:
        artifact = item.get("artifact")
        if not artifact:
            continue
        checksum = artifact["sha256"]
        expected_file = f"{item['productionId']}.{checksum}.mp3"
        path = directory / expected_file
        if artifact["file"] != expected_file or sha256(path) != checksum:
            raise ValueError(f"Artifact hash mismatch: {item['id']}")
        saved = checked.get(item["id"])
        if saved and saved["sha256"] == checksum and saved["productionId"] == item["productionId"]:
            continue
        expected = " ".join(segment["text"] for segment in item["segments"])
        samples = subprocess.check_output([
            "ffmpeg", "-v", "error", "-nostdin", "-xerror", "-i", str(path), "-f", "f32le", "-ar", "16000", "-ac", "1", "pipe:1",
        ])
        segments, _ = model.transcribe(
            np.frombuffer(samples, dtype="<f4"), language=item["language"], beam_size=5, condition_on_previous_text=False, temperature=0
        )
        segments = list(segments)
        recognized = " ".join(segment.text.strip() for segment in segments)
        matched = bool(segments) and words(expected, item["language"]) == words(recognized, item["language"])
        clearly_voiced = all(segment.avg_logprob >= -1 and segment.no_speech_prob < 0.6 for segment in segments)
        checked[item["id"]] = {
            "productionId": item["productionId"], "sha256": checksum, "expected": expected, "recognized": recognized,
            "status": "matched" if matched and clearly_voiced else "needs_review",
        }
        temporary = report.with_suffix(".next")
        temporary.write_text(json.dumps({"format": 1, "modelSha256": model_hash, "items": checked}, ensure_ascii=False, indent=2) + "\n")
        temporary.replace(report)
        print(item["id"], checked[item["id"]]["status"], recognized, flush=True)


if __name__ == "__main__":
    main()
