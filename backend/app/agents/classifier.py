import difflib
import re
from typing import Dict, Any, Optional

class TaskClassifier:
    """
    Task Classifier for Remote Sensing natural language queries and multimodal inputs.
    Routes queries to specialized remote sensing tools.
    """

    _DOMAIN_KEYWORDS = (
        "satellit", "imag", "raster", "sar", "radar", "optical", "sentinel",
        "ndvi", "ndwi", "ndbi", "vari", "backscatter", "microwave", "land",
        "cover", "water", "river", "lake", "flood", "inundat", "ocean", "sea",
        "coast", "harbor", "port", "building", "structure", "urban", "city",
        "road", "highway", "ship", "vessel", "boat", "vegetation", "forest",
        "tree", "crop", "field", "agricult", "deforest", "canopy", "change",
        "differ", "compare", "temporal", "before and after", "evolution",
        "shift", "cloud", "band", "spectral", "reflectance", "histogram",
        "edge", "brightness", "contrast", "heatmap", "mask", "overlay",
        "region", "area", "hectare", "km2", "aoi", "scene", "tile", "pixel",
        "terrain", "soil", "green", "built", "analyze", "profile", "overview",
        "describe", "what do you see", "in this",
        # Common typos (substring-safe)
        "bilding", "bildings", "builing",
    )

    _WORD_BOUNDARY_KEYWORDS = (
        # Hindi / Telugu transliterated terms (matched as whole words to avoid e.g. 'spanish' -> 'pani')
        "paani", "pani", "neeru", "neru", "jal", "khet", "panta", "pachha", "chettu", "imarat",
    )

    _FUZZY_TARGETS = (
        "satellite", "building", "buildings", "structure",
        "vegetation", "forest", "agriculture", "change", "compare",
        "sentinel", "raster",
    )

    @staticmethod
    def _has_fuzzy_domain_word(q: str) -> bool:
        tokens = re.findall(r"[a-z]+", q)
        for tok in tokens:
            if len(tok) >= 6 and difflib.get_close_matches(tok, TaskClassifier._FUZZY_TARGETS, n=1, cutoff=0.85):
                return True
        return False

    @staticmethod
    def _has_word_keyword(q: str) -> bool:
        tokens = set(re.findall(r"[a-z]+", q))
        return bool(tokens.intersection(TaskClassifier._WORD_BOUNDARY_KEYWORDS))

    @staticmethod
    def is_in_scope(query: str) -> bool:
        q = (query or "").strip().lower()
        if not q:
            return False
        if any(kw in q for kw in TaskClassifier._DOMAIN_KEYWORDS):
            return True
        if TaskClassifier._has_word_keyword(q):
            return True
        return TaskClassifier._has_fuzzy_domain_word(q)

    @staticmethod
    def classify(query: str, has_primary: bool, has_secondary: bool, secondary_modality: Optional[str] = None, task_override: Optional[str] = None) -> str:
        if task_override and task_override in [
            "SINGLE_IMAGE_ANALYSIS",
            "CHANGE_DETECTION",
            "OPTICAL_SAR_ANALYSIS",
            "CROSS_SENSOR",
            "OBJECT_LOCALIZATION",
            "VISUAL_QUESTION_ANSWERING",
            "GENERAL_IMAGE_ANALYSIS"
        ]:
            return task_override

        q = (query or "").strip().lower()

        # Reject out-of-scope / non-satellite queries explicitly
        if q and not TaskClassifier.is_in_scope(q):
            return "UNSUPPORTED"

        # Check for Optical + SAR multimodal analysis
        if has_secondary and (secondary_modality == "SAR" or any(w in q for w in ["sar", "radar", "backscatter", "microwave", "optical and sar", "optical + sar"])):
            return "OPTICAL_SAR_ANALYSIS"

        # Check for Change Detection ONLY when query has change/comparison or disaster-event intent
        has_change_intent = any(w in q for w in [
            "change", "changed", "difference", "differ", "compare", "temporal",
            "between", "before and after", "what changed", "evolution", "shift",
            "expansion", "growth", "loss", "gain", "deforest",
            "flood", "flooding", "flooded", "landslide", "debris", "mudflow",
            "disaster", "damage", "what happened",
        ])
        if (has_secondary and has_change_intent) or any(w in q for w in ["change", "changed", "differ", "before and after"]):
            return "CHANGE_DETECTION"

        # Check for Object Localization / Grounding (includes 'identify' and common typos & transliterations)
        has_loc_verb = any(w in q for w in [
            "where", "wher", "localize", "detect", "bounding box", "find ", "identify", "highlight", "outline", "delineate", "segment", "locate", "box"
        ])
        has_loc_target = any(w in q for w in [
            "building", "bilding", "builing", "imarat", "structure", "water", "river", "lake", "pond", "flood", "road", "field", "ship", "vegetation", "forest", "crop", "khet", "panta", "chettu"
        ])
        if has_loc_verb and has_loc_target:
            return "OBJECT_LOCALIZATION"

        # Explicit spectral / profiling keywords -> SingleImageAnalyzer
        has_explicit_index_or_profile = any(w in q for w in [
            "histogram", "spectral", "statistics", "band", "reflectance", "ndvi", "ndwi", "ndbi",
            "vari", "brightness", "contrast", "edge", "metadata", "profile", "overview", "analyze"
        ])
        if has_explicit_index_or_profile:
            return "SINGLE_IMAGE_ANALYSIS"

        # Route water-class queries (without explicit index/profiling request) to VQA / Localization, never SingleImageAnalyzer
        has_water_term = any(w in q for w in ["water", "river", "lake", "pond", "flood"]) or bool(
            set(re.findall(r"[a-z]+", q)).intersection({"paani", "pani", "neeru", "neru", "jal"})
        )
        if has_water_term:
            return "VISUAL_QUESTION_ANSWERING"

        # Check for Visual Question Answering (questions starting with is/are/how/does/what or ending with ?, plus transliterated terms)
        if q.endswith("?") or any(q.startswith(w) for w in ["is ", "are ", "how ", "what ", "does ", "can ", "do ", "why ", "which "]):
            return "VISUAL_QUESTION_ANSWERING"

        if TaskClassifier._has_word_keyword(q):
            return "VISUAL_QUESTION_ANSWERING"

        # Default fallback
        return "SINGLE_IMAGE_ANALYSIS" if has_primary else "GENERAL_IMAGE_ANALYSIS"
