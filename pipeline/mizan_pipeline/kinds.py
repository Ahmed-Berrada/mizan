"""One normalised kind per cosmetic (shampoo, deodorant…), from its categories, else its name.

A wrong kind would suggest a conditioner for a shampoo, so doubt gives no kind at all.
Every pattern is tried on slugs ("creme-de-jour"), where a hyphen is a word boundary.
"""

from __future__ import annotations

import re

from mizan_pipeline.normalize import slugify

# Not a cosmetic, or several products in one box: no kind, whatever else is written.
_NEVER = re.compile(
    r"\b(coffrets?|gift-?sets?|geschenksets?|kits?|trousse|(tooth|hair|make-?up)?-?brush(es)?|brosses?|brossettes?"
    r"|tandenborstels?|razors?|razor-blades|rasoirs?|lames|(male-)?condoms?|preservatifs?|tampons?"
    r"|serviettes?|cotons?|gants?|dish(es|wash\w*|mate)?|cotton-buds|mouchoirs?|tools?|accessor(y|ies)|pinceaux?"
    r"|supplements?|dietary-supplements|complements?-alimentaires?|gelules|lessives?|vaisselle"
    r"|assouplissant|menager|sols|detachant|chiens?|chats?|dogs?|cats?|pets?|chevaux|chaussures?"
    r"|decolorante?s?|decolorations?|decoloril|effaceur-de-coloration|colou?r-remover|bleach"
    r"|(poudre|spray)-(\w+-)*eclaircissante?s?|nippers?|pinces?|lubri\w+|parfum-d-ambiance|bougies?|candles?|diffuseur)\b"
)

# Categories that hold several kinds.
_VAGUE = re.compile(
    r"^(showers?-and-baths?|baths?-and-showers?|bath-body|bad-en-doucheproducten|shaving"
    r"|make-?up|lips|eyes|sun-?care|soins?-solaires?|bains?-et-douches?)$"
)

# First match wins: what is precise or misleading comes before what is broad.
_KINDS: list[tuple[str, str]] = [
    ("wipes", r"lingettes?|wipes|doekjes"),
    ("hand-sanitizer", r"hydro-?alcooli\w*|hydro-?alcoholic\w*|sanitizers?|desinfectant"),
    ("intimate-wash", r"intim\w*"),
    ("nail-polish-remover", r"dissolvants?|nail-polish-remov\w*|nagellakremover"
                            r"|nagellack-?entferner"),
    ("nail-care", r"durcisseurs?|(nail-)?hardeners?|nagelhart\w*"
                  r"|(huiles?|soins?)-(\w+-)*cuticules?|cuticle-(oils?|removers?|erasers?)"
                  r"|nail-(treatments?|repair|oils?)|(?<!vernis-)soins?-(des-)?ongles"),
    ("nail-polish", r"vernis|nail-polish(es)?|nagellak\w*|nagellacke?"),
    # Gone at the next wash: not the same product as a dye.
    ("temporary-hair-colour", r"magic-retouch(?!.*permanent)|uitgroeispray|wash-?out|hair-?chalk\w*"
                              r"|hair-?make-?up|maquillage-pour-cheveux|colorations?-temporaires?"
                              r"|temporary-hair-colou?rs?"),
    ("hair-dye", r"hair-(dyes?|colou?rs?|colou?rants?)|haarverf|colorations?|teintures?|henne"
                 r"|shampoo?ing-colorant"),
    ("dry-shampoo", r"dry-shampoos?|shampoo?ings?-secs?(?!-et)|droogshampoo"),
    ("hair-removal", r"epilat\w+|depilat\w+|hair-removal|ontharing\w*"),
    ("hair-body-wash", r"^(?=.*(wash|gel|shamp|savon|soap|douche|shower))("
                       r".*(?<!apres-)\b(shamp\w+|cheveux|hair)-.*\b(douche|shower|corps|body)"
                       r"|.*\b(douche|shower|corps|body|gel-lavant)-.*(?<!apres-)\b(shamp\w+|cheveux|hair)"
                       r"|.*\b3-(in|en)-1-.*(douche\w*|wash)"
                       r"|.*\b(shamp\w+|douche\w*|wash)-.*3-(in|en)-1)"),
    ("shampoo", r"(?<!apres-)(?<!after-)(shampoo?s?|shampoo?ings?|champu|xampu)"),
    ("conditioner", r"apres-shampoo?ings?|conditioners?|conditionn?eurs?|demelants?|detangl\w+"),
    ("hair-mask", r"(masques?|masks?)-.*(cheveux|capillaires?|hair)|hair-masks?|haarmaskers?"
                  r"|masque-capillaire"),
    ("hair-spray", r"laques?|hair-?sprays?|haarlak|haarspray"),
    ("hair-styling", r"coiffante?s?|hair-(gels?|styling\w*|wax|mousses?)|hair-styling-products"
                     r"|gel-(fixant|cheveux|fixation)\w*|haarstyling\w*|haarmousse|haargel"),
    ("after-shave", r"apres-rasages?|after-?shaves?"),
    ("shaving", r"(mousses?|gels?|cremes?|savons?)-(a|de)-ras\w+"
                r"|shaving-(foams?|gels?|creams?|soaps?)|scheerschuim|scheergel"),
    ("mouthwash", r"bains?-de-bouche|mouth-?wash(es)?|mondwater|mundspulung|rince-bouche"),
    ("toothpaste", r"dentifrices?|tooth-?pastes?|tandpasta|zahnpasta|zahncreme|dentifricio"
                   r"|pasta-de-dientes|dentifrico"),
    ("makeup-remover", r"demaquill\w+|(eye-)?make-?up-removers?|micell\w+|micellar\w*"
                       r"|cleansing-(waters?|milks?)|laits?-nettoyants?|reinigingsmelk"),
    ("mascara", r"mascaras?"),
    ("eyeliner", r"eye-?liners?|eye-pencils?|crayons?-.*yeux|khols?|kajals?"),
    ("eyeshadow", r"eye-?shadows?|(fards?|ombres?)-a-paupieres?|oogschaduw"),
    ("brow", r"sourcils?|eyebrows?|brows?|wenkbrauw\w*"),
    ("foundation", r"foundations?|fonds?-de-teint|(bb|cc)-?cre\w+"),
    # "Soin contour des yeux anti-cernes" is a cream, "Correcteur anti-cernes" covers.
    ("eye-cream", r"contours?-.*yeux|eye-(creams?|contours?)|oogcreme|soins?-(\w+-)?yeux"
                  r"|(cremes?|gels?|serums?|roll-?on|patchs?)-(?!.*correct).*(anti-?cernes?|poches)"),
    ("concealer", r"concealers?|anti-?cernes?|correcteurs?"),
    ("blush", r"blush(es)?|fard-a-joues"),
    ("face-powder", r"poudres?-(libres?|compactes?|matifiantes?)|face-powders?|gezichtspoeder"),
    ("lipstick", r"lipsticks?|rouges?-a-levres|lip-?gloss(es)?|lipliners?|crayon-a-levres"),
    ("lip-balm", r"lip-(balms?|care)|(baumes?|sticks?|soins?|beurre)-.*levres|lippenbalsem"
                 r"|labello"),
    ("self-tanner", r"auto-?bronz\w*|self-?tan\w*|zelfbruin\w*"),
    ("body-scrub", r"(gommages?|exfoliants?)-.*(corps|douche)"
                   r"|(corps|douche)-.*(gommante?|exfoliante?)|body-scrubs?"),
    ("face-scrub", r"face-scrubs?|(gommages?|exfoliants?)-.*visage"),
    ("bath-salts", r"sels?-de-bain|bath-salts?|badzout"),
    ("bubble-bath", r"bains?-(moussants?|douche)|mousse-de-bain|bubble-baths?|badschuim"),
    ("shower-gel", r"douche|shower-?(gels?|creams?|oils?|foam|milk)?|body-?wash"
                   r"|douche(gel|creme)\w*|duschgel|geles?-de-ducha\w*"),
    ("after-sun", r"apres-sol\w+|after-?sun\w*"),
    ("deodorant", r"deos?|deodorants?|desodorantes?|deo(spray|stick|roller)s?|anti-?transpirants?"
                  r"|anti-?perspirants?"),
    ("face-cream", r"(cremes?|soins?|fluides?)-(\w+-)*(de-)?(jour|nuit)|day-(and-night-)?creams?"
                   r"|night-creams?|dagcreme|nachtcreme"),
    ("sunscreen", r"sun-?(screens?|creams?|milk|lotion|spray|block)|(facial-)?sunscreens?"
                  r"|solaires?|in-sun-protections?|zonnebrand\w*|zonbescherming|sonnen\w+"
                  r"|protec\w+-solar|(spf|fps|ip)-?[3-9]\d"),
    ("face-mask", r"face-masks?|masques?-.*visage|gezichtsmaskers?|sheet-masks?"),
    ("face-serum", r"face-serums?|gezichtsserum|serums?-.*visage"),
    ("face-cleanser", r"(gels?|mousses?|creme|eau)-(\w+-)?(nettoyant\w*|lavant\w*)-.*visage"
                      r"|nettoyante?s?-visage|(face|facial)-(wash|cleansers?)|gezichtsreiniging"
                      r"|^cleansers?$"),
    ("hand-wash", r"(savons?|gels?|lave|nettoyant|creme-lavante)-.*mains|hand-?(wash|soaps?)"
                  r"|savons?-liquides?|liquid-soaps?|handzeep"),
    ("hand-cream", r"(cremes?|baumes?|soins?|lotion)-.*mains|hand-?creams?|handcreme"),
    ("foot-cream", r"(cremes?|baumes?|soins?)-.*pieds|foot-creams?|voetcreme"),
    ("body-oil", r"body-oils?|huiles?-.*(corps|massage)|huile-seche|massage-oils?"),
    ("body-cream", r"body-?(milks?|lotions?|creams?|butters?|moisturi[sz]ers?)"
                   r"|(laits?|cremes?|lotions?|baumes?|beurres?)-.*\bcorp(s|orel\w*)"),
    ("face-cream", r"(facial|face|anti-wrinkles?)-(creams?|moisturi[sz]ers?)"
                   r"|cremes?-.*(visage|anti-?rides?|anti-?age)|gezichtscreme\w*"),
    ("perfume", r"eaux?-de-(toilette|parfum|cologne)|colognes?|perfumes|(men|women)-perfumes"
                r"|(heren|dames|unisex-)parfum|^parfums?$"),
    ("soap", r"savon(nette)?s?|(bar-|marseille-)?soaps?|zeep|seife|jabon"
             r"|pains?-(surgras|dermatologique)"),
]  # fmt: skip
_PATTERNS = [(kind, re.compile(rf"\b({pattern})\b")) for kind, pattern in _KINDS]

# A more precise kind than the one categories give.
_REFINES = {
    "hair-body-wash": {"shampoo", "shower-gel"},
    "dry-shampoo": {"shampoo"},
    "temporary-hair-colour": {"hair-dye"},
    "nail-polish-remover": {"nail-polish"},
    "nail-care": {"nail-polish"},
    "eye-cream": {"concealer"},
}

# A care product that "corrects" spots or redness doesn't cover like a concealer.
_NO_CONCEALER = re.compile(r"\b(taches?|imperfections?|rougeurs?|eclat|dermatologique|cible)\b")

_CHILD = re.compile(
    r"\b(bebes?|baby\w*|babies|enfants?|kids?|child(ren)?|junior|kinder|infants?|nourrissons?"
    r"|newborn|\d{1,2}-(a-)?\d{1,2}-(ans|mois|years?)|mustela|biolane)\b"
)


def kind_in(text: str) -> str | None:
    """The kind a slug names, or None."""
    return next((kind for kind, pattern in _PATTERNS if pattern.search(text)), None)


def product_kind(categories: list[str] | None, names: list[str], brand: str | None) -> str | None:
    """'shampoo', 'baby-shampoo'… or None when unknown or doubtful."""
    tags = [slugify(c) for c in categories or [] if c]
    titles = [s for s in (slugify(n) for n in names) if s]
    if any(_NEVER.search(text) for text in (*tags, *titles)):
        return None
    found = {k for tag in tags if not _VAGUE.match(tag) and (k := kind_in(tag))}
    named = next((k for title in titles if (k := kind_in(title))), None)
    for precise, broad in _REFINES.items():
        if precise in found or (named == precise and found & broad):
            found = (found - broad) | {precise}
    if len(found) > 1 or named:
        found.discard("soap")  # "Soaps" is also the parent of shower gels and liquid soaps.
    if named and (not found or named in found or (named == "soap" and len(found) == 1)):
        kind = found.pop() if named == "soap" and found else named
    else:
        # Several kinds, or the pack says something else than the categories: doubt.
        kind = found.pop() if len(found) == 1 and not named else None
    if kind is None or (kind == "concealer" and any(_NO_CONCEALER.search(t) for t in titles)):
        return None
    child = any(_CHILD.search(text) for text in (*tags, *titles, slugify(brand or "")))
    return f"baby-{kind}" if child else kind
