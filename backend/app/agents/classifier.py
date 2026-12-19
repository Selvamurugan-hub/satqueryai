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
        # Common typos & Hindi/Telugu transliterated terms
        "bilding", "bildings", "builing", "paani", "pani", "neeru", "neru",
        "jal", "khet", "panta", "pachha", "chettu", "imarat",
    )

    _FUZZY_TARGETS = (
        "satellite", "water", "river", "flood", "building", "buildings",
        "structure", "urban", "vegetation", "forest", "agriculture", "crop",
        "change", "compare", "sentinel", "ndvi", "ndwi", "ndbi", "raster",
    )

    @staticmethod
    def _has_fuzzy_domain_word(q: str) -> bool:
        tokens = re.findall(r"[a-z]+", q)
        for tok in tokens:
            if len(tok) >= 5 and difflib.get_close_matches(tok, TaskClassifier._FUZZY_TARGETS, n=1, cutoff=0.82):
                return True
        return False

    @staticmethod
    def is_in_scope(query: str) -> bool:
        q = (query or "").strip().lower()
        if not q:
            return False
        if any(kw in q for kw in TaskClassifier._DOMAIN_KEYWORDS):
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

        # Check for Change Detection (2 images or temporal change query)
        if has_secondary or any(w in q for w in [
            "change", "difference", "differ", "compare", "temporal", "between", "before and after", "what changed", "evolution", "shift"
        ]):
            if has_secondary or any(w in q for w in ["change", "differ", "before and after"]):
                return "CHANGE_DETECTION"

        # Check for Object Localization / Grounding (includes common typos & transliterations)
        has_loc_verb = any(w in q for w in [
            "where", "wher", "localize", "detect", "bounding box", "find ", "highlight", "outline", "delineate", "segment", "locate", "box"
        ])
        has_loc_target = any(w in q for w in [
            "building", "bilding", "builing", "imarat", "structure", "water", "river", "lake", "road", "field", "ship", "vegetation", "forest", "crop", "khet", "panta", "chettu"
        ])
        if has_loc_verb and has_loc_target:
            return "OBJECT_LOCALIZATION"

        # Check for Visual Question Answering (questions starting with is/are/how/does/what or ending with ?, plus transliterated water/veg/building questions)
        if q.endswith("?") or any(q.startswith(w) for w in ["is ", "are ", "how ", "what ", "does ", "can ", "do ", "why ", "which "]):
            return "VISUAL_QUESTION_ANSWERING"

        if any(w in q for w in ["paani", "pani", "neeru", "neru", "jal", "khet", "panta", "pachha", "chettu", "imarat"]):
            return "VISUAL_QUESTION_ANSWERING"

        # Check for spectral / single image analysis keywords
        if any(w in q for w in ["histogram", "spectral", "statistics", "band", "reflectance", "ndvi", "vari", "brightness", "contrast", "edge", "metadata", "profile", "overview", "analyze"]):
            return "SINGLE_IMAGE_ANALYSIS"

        # Default fallback
        return "SINGLE_IMAGE_ANALYSIS" if has_primary else "GENERAL_IMAGE_ANALYSIS"
