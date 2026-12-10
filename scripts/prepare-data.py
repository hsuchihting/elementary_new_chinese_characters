"""Build the dictionary index and lesson seed from the source transcription."""

import argparse
import json
import lzma
from pathlib import Path
import re

DATA = Path(__file__).resolve().parent.parent / "data"
GRADE = "國小二年級下學期"
READING = re.compile(r"(?:˙[ㄅ-ㄩ]{1,3}|[ㄅ-ㄩ]{1,3}[ˊˇˋ]?)")


def write_json(name, value, indent=None):
    (DATA / name).write_text(
        json.dumps(value, ensure_ascii=False, indent=indent) + "\n", encoding="utf-8"
    )


def dictionary(path):
    readings = {}
    with lzma.open(path, "rt", encoding="utf-8") as stream:
        for entry in json.load(stream):
            char = entry.get("title", "")
            if not re.fullmatch(r"[\u3400-\u9fff\U00020000-\U000323af]", char):
                continue
            for variant in entry.get("heteronyms", []):
                bopomofo = variant.get("bopomofo", "").strip()
                bopomofo = re.sub(r"^[（(][^）)]+[）)]\s*", "", bopomofo)
                if bopomofo.endswith("˙"):
                    bopomofo = "˙" + bopomofo[:-1]
                if READING.fullmatch(bopomofo):
                    candidates = readings.setdefault(char, [])
                    if bopomofo not in candidates:
                        candidates.append(bopomofo)
    return readings


def lessons(readings):
    source = json.loads((DATA / "source-lessons.json").read_text(encoding="utf-8-sig"))
    table = (DATA / "examples.txt").read_text(encoding="utf-8").splitlines()
    examples = {}
    for line in table:
        if not line or line.startswith("#"):
            continue
        if "|" not in line:
            title = line
            examples[title] = []
        else:
            examples[title].append(line.split("|"))

    result = []
    discrepancies = []
    for number, row in enumerate(source, 1):
        title = row["title"]
        assert row["write"] + row["read"] == "".join(x[0] for x in examples[title]), title
        characters = []
        for offset, (char, reading, words, sentence) in enumerate(examples[title]):
            assert READING.fullmatch(reading), (char, reading)
            is_write = offset < len(row["write"])
            ordinal = offset + 1 if is_write else offset + 1 - len(row["write"])
            tone = "˙" if reading.startswith("˙") else reading[-1:] if reading.endswith(tuple("ˊˇˋ")) else ""
            candidates = readings.get(char, [])
            if reading not in candidates:
                discrepancies.append((char, reading, candidates))
            candidates = list(dict.fromkeys([*candidates, reading]))
            terms = words.split()
            target = terms[0]
            assert target in sentence, (char, sentence)
            characters.append({
                "id": f"L{number:02d}-{'W' if is_write else 'R'}{ordinal:02d}",
                "char": char,
                "type": "write" if is_write else "read",
                "zhuyin": {
                    "symbols": list(reading.strip("˙ˊˇˋ")),
                    "tone": tone,
                    "is_polyphonic": len(candidates) > 1,
                    "candidate_readings": candidates,
                },
                "words": terms,
                "sentence": sentence.replace(target, f"【{target}】", 1),
                "verified": False,
            })
        result.append({
            "grade": GRADE,
            "lesson_number": number,
            "lesson_title": title,
            "characters": characters,
        })
    return result, discrepancies


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("dictionary_xz", type=Path)
    args = parser.parse_args()
    index = dictionary(args.dictionary_xz)
    seed, differences = lessons(index)
    write_json("readings.json", index)
    write_json("lessons.json", seed, 2)
    print(f"{len(index)} dictionary characters")
    for differences_row in differences:
        print(*differences_row)
