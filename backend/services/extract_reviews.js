(args) => {
    let blocks = [...document.querySelectorAll(args.reviewSelector)];
    const knownMarkup = blocks.length > 0;
    const metadata = /local guide|\d+\s+(ulasan|foto|reviews?|photos?)\b|(lalu|ago)$/i;
    const isAfter = (node, marker) =>
        Boolean(marker) && Boolean(
            marker.compareDocumentPosition(node) & Node.DOCUMENT_POSITION_FOLLOWING
        );

    // Fallback for new Google Maps DOM where data-review-id / jftiEf is missing
    if (blocks.length === 0) {
        const stars = [...document.querySelectorAll("span[role='img'][aria-label*='bintang'], span[role='img'][aria-label*='star']")];
        blocks = stars.map(star => {
            let parent = star.parentElement;
            for (let i = 0; i < 8; i++) {
                if (!parent) break;
                // Review blocks usually contain date text and author text
                if (parent.tagName === 'DIV' && parent.innerText && parent.innerText.length > 15) {
                    const text = parent.innerText.toLowerCase();
                    if (text.includes('lalu') || text.includes('ago') || text.includes('baru ini')) {
                        // Return the topmost container that still looks like a single review (usually has a specific class length or isn't the whole feed)
                        if (parent.parentElement && parent.parentElement.children.length > 2) {
                             return parent;
                        }
                    }
                }
                parent = parent.parentElement;
            }
            return null;
        }).filter(Boolean);
        blocks = [...new Set(blocks)];
    }

    const results = [];
    const seenElements = new Set();

    for (const block of blocks) {
        if (seenElements.has(block)) continue;
        seenElements.add(block);

        // A review without text can still carry an owner reply, which uses the
        // same text class. Everything from the reply heading on is not a review.
        const ownerReply = block.querySelector(".CDe7pd") ||
            [...block.querySelectorAll("span, div")].find(element =>
                /^(Respons dari pemilik|Response from the owner)/i.test(element.textContent.trim())
            );

        let text = "";
        for (const selector of args.textSelectors) {
            const element = [...block.querySelectorAll(selector)].find(
                candidate => !isAfter(candidate, ownerReply)
            );
            const candidate = element?.innerText?.trim() || "";
            if (candidate && !["Lainnya", "More"].includes(candidate)) {
                text = candidate;
                break;
            }
        }
        // Longest-span fallback, only when Google's known markup is gone.
        // With known markup, missing text means a rating-only review.
        if (!text && !knownMarkup) {
             const spans = [...block.querySelectorAll("span")]
                 .filter(span => !isAfter(span, ownerReply));
             let longest = "";
             for (const span of spans) {
                 const t = span.innerText?.trim() || "";
                 if (t.length > longest.length && !t.includes("bintang") && !t.includes("star") && !metadata.test(t) && t.length > 10) {
                     longest = t;
                 }
             }
             if (longest.length > 15) text = longest;
        }
        if (!text) continue;

        const ratingElement = block.querySelector(
            "span[role='img'][aria-label*='bintang'], " +
            "span[role='img'][aria-label*='star'], " +
            "span.kvMYJc[aria-label], span[aria-label*='bintang'], span[aria-label*='star']"
        );
        const ratingLabel = ratingElement?.getAttribute("aria-label") || "";
        const ratingMatch = ratingLabel.match(/([1-5])(?:[.,]\d+)?/);
        const rating = ratingMatch ? Number(ratingMatch[1]) : null;

        const authorElement = block.querySelector(".d4r55, [class*='fontHeadlineSmall']") || block.querySelector("div[class*='title'], div[class*='name']");
        const rawAuthor = authorElement?.innerText?.trim() || "Anonim";
        const author = rawAuthor === "Anonim"
            ? rawAuthor
            : rawAuthor.split(/\s+/).map(part => {
                const characters = [...part];
                return characters.length > 1
                    ? characters[0] + "*".repeat(Math.min(characters.length - 1, 20))
                    : part;
            }).join(" ");

        const dateElement = block.querySelector(".rsqaWe") || block.querySelector("span:not([aria-label])");
        const date = dateElement?.innerText?.trim() || "";
        const idElement = block.matches("[data-review-id]")
            ? block
            : block.querySelector("[data-review-id]");
        const reviewId = idElement?.getAttribute("data-review-id") || null;

        results.push({
            review_id: reviewId,
            author,
            date,
            rating,
            text: text.slice(0, 5000),
        });
    }
    return results;
}
