"""Public compass lookup; reuse reviewed sectors without exposing the table."""
from .operations.fengshui import mountain_at
from .runtime_catalog import RuntimeUnavailable

_FIELDS = ("mountain", "direction", "element", "start_degrees", "end_degrees",
           "center_degrees", "wraps_zero")


def _sector(degrees):
    try:
        row = mountain_at(degrees)
        facts = {key: row[key] for key in _FIELDS}
        center = facts["center_degrees"]
        if (facts["start_degrees"] != (center - 7.5) % 360 or
                facts["end_degrees"] != (center + 7.5) % 360 or
                facts["wraps_zero"] != (facts["start_degrees"] > facts["end_degrees"])):
            raise ValueError("Inconsistent sector geometry")
        return facts, row["opposite"]["mountain"]
    except (ValueError, TypeError, KeyError, OSError) as error:
        raise RuntimeUnavailable("Reviewed compass sector unavailable") from error


def compass_inputs(inputs):
    if "mountain" not in inputs:
        return inputs
    if set(inputs) != {"mountain"} or not isinstance(inputs["mountain"], str):
        raise ValueError("Choose precisely one mountain or a measurement angle")
    matches = []
    for degrees in range(0, 360, 15):
        sector, _ = _sector(degrees)
        if sector["center_degrees"] != degrees:
            raise RuntimeUnavailable("Reviewed compass center unavailable")
        if sector["mountain"] == inputs["mountain"]:
            matches.append(degrees)
    if not matches:
        raise ValueError("Unknown mountain")
    if len(matches) != 1:
        raise RuntimeUnavailable("Reviewed compass mountain is ambiguous")
    return {"degrees": matches[0]}


def compass_facts(chart):
    sector, opposite = _sector(chart["degrees"])
    facing, reverse = _sector((chart["degrees"] + 180) % 360)
    if (sector["mountain"] != chart["mountain"] or
            sector["element"] != chart["mountain_element"] or
            facing["mountain"] != chart["opposite"] or
            opposite != facing["mountain"] or reverse != sector["mountain"]):
        raise RuntimeUnavailable("Reviewed compass facts disagree")
    return {**chart, "sector": sector, "opposite_sector": facing}
