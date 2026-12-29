"""Browser tests against small HTML pages that mimic the Google Maps DOM."""

import unittest

from playwright.async_api import Error as PlaywrightError
from playwright.async_api import async_playwright

from services import scraper


STARS = '<span class="kvMYJc" role="img" aria-label="{rating} bintang"></span>'
BADGE = "<button><div class='d4r55'>Budi Santoso</div><span>Local Guide · 43 ulasan · 120 foto</span></button>"


def review_block(review_id: str, rating: int, text: str = "", reply: str = "") -> str:
    body = f"<div class='MyEned'><span class='wiI7pd'>{text}</span></div>" if text else ""
    answer = (
        "<div class='CDe7pd'><span>Respons dari pemilik</span>"
        f"<div class='wiI7pd'>{reply}</div></div>"
        if reply
        else ""
    )
    return (
        f"<div class='jftiEf' data-review-id='{review_id}'>{BADGE}"
        f"<div>{STARS.format(rating=rating)}<span class='rsqaWe'>3 bulan lalu</span></div>"
        f"{body}{answer}</div>"
    )


# The "more reviews" button opens a sign-in dialog that covers the page, as
# Google Maps does for signed-out visitors. The reviews tab works normally.
SIGNED_OUT_PAGE = f"""
<style>#dialog {{ display: none; position: fixed; inset: 0; background: white; }}</style>
<h1 class="DUwDvf">Taman Contoh</h1>
<span>Anda melihat tampilan terbatas dari Google Maps.</span>
<button role="tab" aria-selected="false" aria-label="Ulasan untuk Taman Contoh"
  onclick="this.setAttribute('aria-selected', 'true');
           document.getElementById('feed').style.display = 'block'">Ulasan</button>
<button jsaction="pane.reviewChart.moreReviews" aria-label="Ulasan lainnya (99)"
  onclick="document.getElementById('dialog').style.display = 'block'">Ulasan lainnya</button>
<div id="feed" role="feed" style="display:none">{review_block("a", 5, "Tempatnya bagus")}</div>
<div id="dialog" role="dialog">Login ke Google</div>
"""


class ScraperDOMTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self) -> None:
        self.playwright = await async_playwright().start()
        self.addAsyncCleanup(self.playwright.stop)
        try:
            self.browser = await self.playwright.chromium.launch()
        except PlaywrightError as exc:
            if "Executable doesn't exist" in str(exc):
                self.skipTest("Chromium is missing: run `playwright install chromium`.")
            raise
        self.addAsyncCleanup(self.browser.close)
        self.page = await self.browser.new_page()

    async def _extract(self, content: str) -> list[dict]:
        await self.page.set_content(content)
        return await self.page.evaluate(
            scraper._EXTRACT_REVIEWS_JS,
            {
                "reviewSelector": scraper.REVIEW_BLOCK_SELECTOR,
                "textSelectors": scraper.REVIEW_TEXT_SELECTORS,
            },
        )

    async def _open_results(self, results: str) -> None:
        async def respond(route) -> None:
            is_place = "/maps/place/" in route.request.url
            await route.fulfill(
                content_type="text/html",
                body='<h1 class="DUwDvf">Taman Contoh</h1>' if is_place else results,
            )

        await self.page.route("**/*", respond)
        await self.page.goto("https://www.google.com/maps/search/taman")

    async def test_result_opens_even_when_its_click_never_shows_the_place(self) -> None:
        # Signed-in Google Maps can change the address on click without ever
        # drawing the place panel.
        await self._open_results(
            '<h1 class="fontTitleLarge">Hasil</h1>'
            '<a class="hfpxzc" href="https://www.google.com/maps/place/Taman+Contoh"'
            ' onclick="event.preventDefault()">Taman Contoh</a>'
        )
        self.assertTrue(await scraper._select_first_place(self.page))
        self.assertIn("/maps/place/Taman+Contoh", self.page.url)

    async def test_result_with_an_outside_link_is_clicked_not_opened(self) -> None:
        await self._open_results(
            '<a class="hfpxzc" href="https://example.com/maps/place/x" onclick="event.preventDefault();'
            "document.body.innerHTML = '<h1 class=DUwDvf>Taman</h1>'\">Taman</a>"
        )
        self.assertTrue(await scraper._select_first_place(self.page))
        self.assertIn("www.google.com/maps/search", self.page.url)

    async def _preview(self, images: str) -> dict:
        async def respond(route) -> None:
            await route.fulfill(
                content_type="text/html", body=f'<h1 class="DUwDvf">Taman Contoh</h1>{images}'
            )

        await self.page.route("**/*", respond)
        await self.page.goto(
            "https://www.google.com/maps/place/Taman/@-6.1,106.1,17z/data=!8m2!3d-6.25!4d106.75"
        )
        return await scraper._extract_place_preview(self.page)

    async def test_place_photo_is_never_a_person_or_another_place(self) -> None:
        reviewer = (
            '<button jsaction="pane.x.review.reviewerLink">'
            '<img src="https://lh3.googleusercontent.com/a-/orang=w36-h36"></button>'
        )
        other_place = '<img src="https://lh3.googleusercontent.com/grass-cs/lain=w156-h114">'
        gallery = (
            '<button class="K4UgGe">'
            '<img src="https://lh3.googleusercontent.com/gps-cs-s/taman=w397-h298"></button>'
        )
        preview = await self._preview(reviewer + other_place)
        self.assertIsNone(preview["photo_url"])
        # The map shown instead marks the place, not the centre of the view.
        self.assertEqual((preview["latitude"], preview["longitude"]), (-6.25, 106.75))

        preview = await self._preview(reviewer + other_place + gallery)
        self.assertEqual(
            preview["photo_url"], "https://lh3.googleusercontent.com/gps-cs-s/taman=w397-h298"
        )

    async def test_place_photo_survives_image_blocking(self) -> None:
        # Google Maps removes the header photo when it fails to load.
        async def respond(route) -> None:
            if route.request.resource_type == "image":
                await scraper._block_heavy_resources(route, route.request)
            else:
                await route.fulfill(
                    content_type="text/html",
                    body='<h1 class="DUwDvf">Taman</h1><button jsaction="pane.x.heroHeaderImage">'
                    '<img src="https://lh3.googleusercontent.com/grass-cs/taman=w408-h544"'
                    ' onerror="this.remove()"></button>',
                )

        await self.page.route("**/*", respond)
        await self.page.goto("https://www.google.com/maps/place/Taman")
        preview = await scraper._extract_place_preview(self.page)
        self.assertEqual(
            preview["photo_url"], "https://lh3.googleusercontent.com/grass-cs/taman=w408-h544"
        )

    async def test_account_picture_in_the_photo_header_is_rejected(self) -> None:
        preview = await self._preview(
            '<button jsaction="pane.heroHeaderImage">'
            '<img src="https://lh3.googleusercontent.com/a/orang=w36-h36"></button>'
        )
        self.assertIsNone(preview["photo_url"])

    async def test_owner_reply_is_not_read_as_the_review(self) -> None:
        reviews = await self._extract(
            review_block("a", 1, reply="Terima kasih atas ulasan luar biasa Anda!")
            + review_block("b", 2, "Toilet kotor", reply="Mohon maaf atas kendalanya")
        )
        self.assertEqual([item["text"] for item in reviews], ["Toilet kotor"])

    async def test_rating_without_text_is_not_filled_with_the_author_badge(self) -> None:
        self.assertEqual(await self._extract(review_block("a", 5)), [])

    async def test_unknown_markup_still_yields_text_but_not_the_reply(self) -> None:
        def block(text: str, reply: str) -> str:
            return (
                f"<div><div><span>Local Guide · 43 ulasan · 120 foto</span></div>"
                f"<div>{STARS.format(rating=2)}<span>3 bulan lalu</span></div>"
                f"<div><span>{text}</span></div>"
                f"<div><span>Respons dari pemilik</span><span>{reply}</span></div></div>"
            )

        reply = "Terima kasih banyak atas masukan Anda yang sangat berharga bagi kami"
        reviews = await self._extract(
            "<div>"
            + block("Antreannya panjang sekali", reply)
            + block("", reply)
            + block("Pelayanannya lambat sekali", reply)
            + "</div>"
        )
        self.assertEqual(
            [item["text"] for item in reviews],
            ["Antreannya panjang sekali", "Pelayanannya lambat sekali"],
        )

    async def test_reviews_tab_is_used_before_the_sign_in_button(self) -> None:
        await self.page.set_content(SIGNED_OUT_PAGE)
        self.assertTrue(await scraper._open_reviews_panel(self.page))
        self.assertFalse(await self.page.locator("#dialog").is_visible())


if __name__ == "__main__":
    unittest.main()
