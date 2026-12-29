"""Build the sample analysis shown when no backend is available.

The place and every review below are invented, so the published demo contains
nobody's real review. The results are not: they come from the same endpoint and
models as a live analysis. Run from the backend folder:

    python -m scripts.build_demo
"""

import asyncio
import json
from pathlib import Path
from typing import Any, AsyncIterator
from unittest.mock import patch

import httpx

import main

OUTPUT = Path(__file__).resolve().parents[2] / "frontend/src/demo/analysis.json"
SOURCE = "Sample data"

# (author, date, rating, text)
REVIEWS = [
    ("R*** A****", "2 hari lalu", 5, "Kopinya enak dan pelayanannya ramah. Tempat duduknya nyaman untuk kerja, wifi juga kencang."),
    ("D*** P******", "3 hari lalu", 1, "Pelayanan lambat sekali, pesan kopi susu nunggu 40 menit. Kasirnya juga gak ramah."),
    ("S*** M*****", "4 hari lalu", 4, "Suasana tenang, cocok buat nugas. Kopi susu gula arennya enak."),
    ("J**** T*****", "5 hari lalu", 5, "Great coffee and friendly staff. The garden area is lovely in the evening."),
    ("A*** W*****", "seminggu lalu", 2, "Parkirnya sempit dan susah. Makanan datang sudah dingin."),
    ("N*** K*****", "seminggu lalu", 5, "Tempatnya bersih, pelayanannya cepat, harganya juga terjangkau. Pasti balik lagi."),
    ("B*** S******", "seminggu lalu", 3, "Kopinya biasa saja, harga standar seperti kedai lain."),
    ("L*** H*****", "2 minggu lalu", 1, "Toiletnya kotor dan bau. Meja lengket, tidak bersih sama sekali."),
    ("F*** R*****", "2 minggu lalu", 5, "Kecewa berat, pesanan salah dua kali dan tidak ada permintaan maaf dari pelayan."),
    ("M*** Y*****", "2 minggu lalu", 4, "Kopi enak, kuenya juga enak. Suasana nyaman walau agak ramai di akhir pekan."),
    ("P**** L***", "2 minggu lalu", 2, "The coffee was cold and the waiter was rude. Very disappointing for the price."),
    ("I*** G*****", "3 minggu lalu", 5, "Baristanya ramah dan sabar menjelaskan jenis kopi. Kopi manual brew terbaik di sini."),
    ("T*** N*****", "3 minggu lalu", 4, "Tempat nyaman, musiknya tidak terlalu keras. Colokan listrik banyak."),
    ("E*** S*****", "3 minggu lalu", 1, "Harga mahal tapi porsinya kecil. Rasanya gak enak, kopinya terlalu pahit."),
    ("H*** B*****", "sebulan lalu", 5, "Taman belakangnya bagus, anak-anak senang bermain. Pelayanan ramah."),
    ("C*** D*****", "sebulan lalu", 3, "Buka jam 8 pagi sampai jam 10 malam. Ada menu makan siang."),
    ("O*** F*****", "sebulan lalu", 4, "Kue kejunya lembut dan enak. Pelayanan cepat walaupun sedang ramai."),
    ("K*** V*****", "sebulan lalu", 2, "AC mati waktu saya datang, panas sekali. Pelayan juga lambat menanggapi."),
    ("G*** Z*****", "2 bulan lalu", 1, "Pelayanannya ramah, kopinya enak, dan tempatnya bersih sekali. Sangat puas!"),
    ("W*** U*****", "2 bulan lalu", 5, "Suasananya nyaman dan tenang. Kopinya enak, harganya terjangkau."),
    ("Y*** Q*****", "2 bulan lalu", 2, "Wifi sering putus dan parkir penuh. Tidak nyaman untuk kerja."),
    ("V*** J*****", "3 bulan lalu", 4, "Nice place to work, fast wifi and good food. Parking is a bit difficult."),
    ("Z*** E*****", "3 bulan lalu", 5, "Mantap! Kopinya enak, tempatnya bersih, stafnya ramah."),
    ("U*** I*****", "3 bulan lalu", 3, "Saya datang hari Minggu sore bersama keluarga, pesan dua kopi dan satu teh."),
]


async def _sample_scraper(*_: Any) -> AsyncIterator[dict[str, Any]]:
    yield {
        "status": "Sample reviews loaded.",
        "stage": "scraping",
        "progress": 80,
        "data": [
            {
                "review_id": f"sample-{number}",
                "author": author,
                "date": date,
                "rating": rating,
                "text": text,
            }
            for number, (author, date, rating, text) in enumerate(REVIEWS, start=1)
        ],
    }


async def build() -> dict[str, Any]:
    transport = httpx.ASGITransport(app=main.app)
    with patch.object(main, "scrape_google_maps_reviews", _sample_scraper):
        async with main.app.router.lifespan_context(main.app):
            async with httpx.AsyncClient(
                transport=transport, base_url="http://testserver", timeout=600
            ) as client:
                response = await client.get(
                    "/api/analyze",
                    params={"url": "https://www.google.com/maps/place/Sample"},
                )
                response.raise_for_status()
    events = [
        json.loads(line.removeprefix("data: "))
        for line in response.text.splitlines()
        if line.startswith("data: ")
    ]
    problems = [event for event in events if event.get("error") or event.get("warning")]
    if problems or events[-1].get("stage") != "complete":
        raise RuntimeError(f"The sample analysis is incomplete: {problems or events[-1]}")
    result = events[-1]
    result["meta"]["source"] = SOURCE
    result["meta"]["requested_count"] = len(REVIEWS)
    return result


if __name__ == "__main__":
    analysis = asyncio.run(build())
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT.write_text(
        json.dumps(analysis, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
        newline="\n",
    )
    print(f"Wrote {OUTPUT}")
