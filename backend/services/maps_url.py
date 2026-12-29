"""Validate Google Maps links before a browser opens them."""

import re
import urllib.parse
from dataclasses import dataclass


GOOGLE_BASE_DOMAINS = {
    "google.com",
    "google.co.id",
    "google.co.uk",
    "google.com.au",
    "google.ca",
    "google.de",
    "google.fr",
    "google.co.jp",
    "google.co.kr",
    "google.com.sg",
    "google.com.my",
}

SHORT_MAP_HOSTS = {"maps.app.goo.gl", "goo.gl"}


class InvalidMapsInput(ValueError):
    pass


@dataclass(frozen=True)
class ScrapeTarget:
    original: str
    url: str
    kind: str


def is_google_host(hostname: str) -> bool:
    host = hostname.lower().rstrip(".")
    if host in SHORT_MAP_HOSTS:
        return True
    for prefix in ("", "www.", "maps."):
        if host.startswith(prefix) and host.removeprefix(prefix) in GOOGLE_BASE_DOMAINS:
            return True
    return False


def build_scrape_target(value: str) -> ScrapeTarget:
    cleaned = value.strip()
    if len(cleaned) < 2:
        raise InvalidMapsInput("Paste a Google Maps place link.")
    if len(cleaned) > 2048:
        raise InvalidMapsInput("The input is too long.")

    if re.match(r"^(?:www\.|maps\.)?google\.", cleaned, flags=re.IGNORECASE):
        cleaned = f"https://{cleaned}"
    elif cleaned.lower().startswith(("maps.app.goo.gl/", "goo.gl/maps/")):
        cleaned = f"https://{cleaned}"

    parsed = urllib.parse.urlparse(cleaned)
    if parsed.scheme or parsed.netloc:
        if parsed.scheme.lower() != "https":
            raise InvalidMapsInput("The Google Maps link must use HTTPS.")
        if parsed.username or parsed.password:
            raise InvalidMapsInput("Links containing credentials are not allowed.")
        hostname = (parsed.hostname or "").lower()
        if not is_google_host(hostname):
            raise InvalidMapsInput("Only official Google Maps links are allowed.")
        if hostname == "goo.gl" and not parsed.path.startswith("/maps"):
            raise InvalidMapsInput("That goo.gl link is not a Google Maps link.")
        if hostname not in SHORT_MAP_HOSTS and "/maps" not in parsed.path:
            raise InvalidMapsInput("The Google link does not point to Google Maps.")
        return ScrapeTarget(original=value, url=cleaned, kind="url")

    raise InvalidMapsInput(
        "The input must be an official Google Maps link, not a place name."
    )


def query_from_maps_url(url: str) -> str | None:
    parsed = urllib.parse.urlparse(url)
    segments = [segment for segment in parsed.path.split("/") if segment]
    if "place" in segments:
        index = segments.index("place")
        if index + 1 < len(segments):
            query = urllib.parse.unquote_plus(segments[index + 1]).strip()
            if query:
                return query
    query_values = urllib.parse.parse_qs(parsed.query).get("query", [])
    if query_values and query_values[0].strip():
        return query_values[0].strip()
    return None
