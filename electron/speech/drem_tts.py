# DREM speech helper: runs Silero TTS locally. Reads one JSON request per line on stdin and
# answers one JSON line on stdout. No network access is needed once the models are installed.
import json
import os
import sys
import wave

import torch

MODELS = {"ru": "v5_ru.pt", "uk": "v5_cis_base_nostress.pt"}
SPEAKER_PREFIX = {"uk": "ukr_"}
SAMPLE_RATE = 24000
HERE = os.path.dirname(os.path.abspath(__file__))

torch.set_num_threads(max(1, min(4, os.cpu_count() or 1)))
loaded = {}


def model_for(lang):
    if lang not in MODELS:
        raise ValueError(f"unsupported language {lang}")
    if lang not in loaded:
        importer = torch.package.PackageImporter(os.path.join(HERE, "models", MODELS[lang]))
        model = importer.load_pickle("tts_models", "model")
        model.to(torch.device("cpu"))
        loaded[lang] = model
    return loaded[lang]


def speakers(lang):
    names = list(model_for(lang).speakers)
    prefix = SPEAKER_PREFIX.get(lang)
    names = [n for n in names if n != "random" and (prefix is None or n.startswith(prefix))]
    return names


def speak(lang, text, speaker, out):
    model = model_for(lang)
    options = {"text": text, "speaker": speaker, "sample_rate": SAMPLE_RATE}
    if lang == "ru":
        # Automatic stress, ё and homographs for words without a "+" mark from the card.
        options.update(put_accent=True, put_yo=True, put_stress_homo=True, put_yo_homo=True)
    audio = model.apply_tts(**options)
    pcm = (audio.clamp(-1, 1) * 32767).to(torch.int16).numpy().tobytes()
    tmp = out + ".tmp"
    with wave.open(tmp, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SAMPLE_RATE)
        w.writeframes(pcm)
    os.replace(tmp, out)
    return {"file": out}


def handle(req):
    cmd = req.get("cmd")
    if cmd == "ping":
        return {"ok": True}
    if cmd == "speakers":
        return {"speakers": speakers(req["lang"])}
    if cmd == "speak":
        return speak(req["lang"], req["text"], req["speaker"], req["out"])
    raise ValueError(f"unknown command {cmd}")


def main():
    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        req = {}
        try:
            req = json.loads(line)
            res = handle(req)
        except Exception as exc:  # reported to the app, which falls back to system voices
            res = {"error": f"{type(exc).__name__}: {exc}"}
        res["id"] = req.get("id")
        sys.stdout.write(json.dumps(res) + "\n")
        sys.stdout.flush()


if __name__ == "__main__":
    main()
