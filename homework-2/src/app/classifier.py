"""Rule-based ticket classifier.

Deterministic keyword scoring - no ML, so every decision is explainable.

Category: each keyword has a weight; the category with the highest total wins.
Ties break by ``CATEGORY_ORDER``. No match at all -> ``other``.

Priority: the first non-empty level in the order urgent > high > low wins;
no match -> medium. ("critical suggestion" is therefore urgent.)

Confidence (0..1) = mean(category_confidence, priority_confidence) where
  category_confidence = share * (0.5 + 0.5 * strength)
      share    = winning score / sum of all category scores
      strength = min(1, winning score / 3)
      (no category match -> 0.2)
  priority_confidence = 0.9 if a priority keyword matched else 0.5 (default).
"""
import re
from dataclasses import dataclass, field
from typing import Dict, List, Optional, Tuple

from .models import Category, Priority


@dataclass(frozen=True)
class Keyword:
    label: str
    weight: int = 1
    pattern: Optional[str] = None  # regex (already lower-case); defaults to label


def _compile(kw: Keyword) -> "re.Pattern[str]":
    body = kw.pattern if kw.pattern is not None else re.escape(kw.label)
    return re.compile(r"(?<![a-z0-9])(?:%s)(?![a-z0-9])" % body)


CANT_ACCESS = Keyword("can't access", 2, r"can(?:'|\s)?t access|cannot access|can not access|unable to access")

CATEGORY_KEYWORDS: Dict[Category, List[Keyword]] = {
    Category.account_access: [
        CANT_ACCESS,
        Keyword("login", 1, r"log[\s-]?in|logging in"),
        Keyword("password", 2),
        Keyword("2fa", 2, r"2fa|two[\s-]factor|mfa"),
        Keyword("locked out", 2, r"locked out|account (?:is )?locked"),
        Keyword("sign in", 1, r"sign[\s-]?in"),
        Keyword("authentication", 1),
    ],
    Category.technical_issue: [
        Keyword("error", 1, r"errors?"),
        Keyword("crash", 2, r"crash(?:es|ed|ing)?"),
        Keyword("exception", 1),
        Keyword("not working", 1, r"not working|doesn't work|does not work|stopped working"),
        Keyword("timeout", 1, r"time[sd]?[\s-]?outs?"),
        Keyword("slow", 1),
        Keyword("freeze", 1, r"freez(?:e|es|ing)|frozen"),
        Keyword("failure", 1, r"fail(?:s|ed|ure|ing)?"),
        Keyword("broken", 1),
    ],
    Category.billing_question: [
        Keyword("payment", 2),
        Keyword("invoice", 2, r"invoices?"),
        Keyword("refund", 2, r"refunds?|refunded"),
        Keyword("charge", 1, r"charges?|charged"),
        Keyword("billing", 2),
        Keyword("subscription", 1),
        Keyword("credit card", 1),
        Keyword("receipt", 1),
    ],
    Category.feature_request: [
        Keyword("feature request", 2),
        Keyword("feature", 1),
        Keyword("enhancement", 2),
        Keyword("suggestion", 1, r"suggest(?:ion|ions|ed)?"),
        Keyword("would be nice", 2, r"would be (?:nice|great)|it would be great"),
        Keyword("please add", 1),
        Keyword("improvement", 1),
    ],
    Category.bug_report: [
        Keyword("steps to reproduce", 3, r"steps to reproduce|repro steps"),
        Keyword("reproduce", 2, r"reproduc(?:e|ed|ible|ing)"),
        Keyword("expected", 1),
        Keyword("actual", 1),
        Keyword("bug", 2, r"bugs?"),
        Keyword("defect", 2),
        Keyword("regression", 2),
    ],
}

# Tie-break order when two categories have the same score.
CATEGORY_ORDER = [
    Category.account_access,
    Category.billing_question,
    Category.bug_report,
    Category.technical_issue,
    Category.feature_request,
]

PRIORITY_KEYWORDS: List[Tuple[Priority, List[Keyword]]] = [
    (
        Priority.urgent,
        [
            CANT_ACCESS,
            Keyword("critical"),
            Keyword("production down", 1, r"production (?:is )?down|prod(?:uction)? outage"),
            Keyword("security"),
            Keyword("urgent"),
        ],
    ),
    (Priority.high, [Keyword("important"), Keyword("blocking", 1, r"blocking|blocker|blocked"), Keyword("asap")]),
    (Priority.low, [Keyword("minor"), Keyword("cosmetic"), Keyword("suggestion", 1, r"suggestions?")]),
]

_CATEGORY_RX = {c: [(k, _compile(k)) for k in kws] for c, kws in CATEGORY_KEYWORDS.items()}
_PRIORITY_RX = [(p, [(k, _compile(k)) for k in kws]) for p, kws in PRIORITY_KEYWORDS]


@dataclass
class ClassificationResult:
    category: Category
    priority: Priority
    confidence: float
    reasoning: str
    keywords_found: List[str] = field(default_factory=list)


def _normalise(text: str) -> str:
    return re.sub(r"\s+", " ", text.replace("’", "'").lower())


def classify(subject: str, description: str) -> ClassificationResult:
    text = _normalise("%s\n%s" % (subject, description))

    scores: Dict[Category, int] = {}
    hits: Dict[Category, List[str]] = {}
    for cat, rules in _CATEGORY_RX.items():
        for kw, rx in rules:
            if rx.search(text):
                scores[cat] = scores.get(cat, 0) + kw.weight
                hits.setdefault(cat, []).append(kw.label)

    if scores:
        best = max(scores.values())
        category = next(c for c in CATEGORY_ORDER if scores.get(c) == best)
        total = sum(scores.values())
        category_conf = (best / total) * (0.5 + 0.5 * min(1.0, best / 3))
        category_reason = "category '%s' (score %d of %d) from keywords: %s" % (
            category.value, best, total, ", ".join(hits[category]),
        )
    else:
        category, category_conf = Category.other, 0.2
        category_reason = "no category keywords matched, defaulting to 'other'"

    priority, prio_hits = Priority.medium, []
    for level, rules in _PRIORITY_RX:
        found = [kw.label for kw, rx in rules if rx.search(text)]
        if found:
            priority, prio_hits = level, found
            break
    if prio_hits:
        priority_conf = 0.9
        priority_reason = "priority '%s' from keywords: %s" % (priority.value, ", ".join(prio_hits))
    else:
        priority_conf = 0.5
        priority_reason = "no priority keywords matched, defaulting to 'medium'"

    keywords: List[str] = []
    for kw in hits.get(category, []) + prio_hits:
        if kw not in keywords:
            keywords.append(kw)

    return ClassificationResult(
        category=category,
        priority=priority,
        confidence=round((category_conf + priority_conf) / 2, 2),
        reasoning="; ".join([category_reason, priority_reason]),
        keywords_found=keywords,
    )
