import datetime
import re
import httpx
from fastapi import APIRouter, Depends, Path, Query, HTTPException, status
from fastapi.responses import Response
from sqlalchemy.orm import Session
from app.database import get_db
from app.cache import get_cached_response, set_cached_response
from app.security import verify_api_key
from app.schemas import TrafficIncidentsResponse
from app.config import settings

router = APIRouter(prefix="/v1/traffic", tags=["Live Traffic Engine (TomTom Adapter)"])

BBOX_REGEX = re.compile(r"^-?\d+(?:\.\d+)?,-?\d+(?:\.\d+)?,-?\d+(?:\.\d+)?,-?\d+(?:\.\d+)?$")
_tomtom_quota_tracker = {"date": None, "count": 0}


def _check_and_increment_tomtom_quota():
    today = datetime.date.today().isoformat()
    if _tomtom_quota_tracker["date"] != today:
        _tomtom_quota_tracker["date"] = today
        _tomtom_quota_tracker["count"] = 0
    if _tomtom_quota_tracker["count"] >= settings.MAX_TOMTOM_REQUESTS_PER_DAY:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Daily external traffic API quota reached. Please try again tomorrow."
        )
    _tomtom_quota_tracker["count"] += 1


@router.get("/flow/{z}/{x}/{y}")
async def get_traffic_flow_tile(
    z: int = Path(..., ge=0, le=22),
    x: int = Path(..., ge=0),
    y: int = Path(..., ge=0),
    _=Depends(verify_api_key)
):
    if not settings.TOMTOM_API_KEY:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail={
                "error": "CREDENTIALS_NOT_CONFIGURED",
                "message": "TomTom Traffic Flow API key is not configured.",
                "provider": "TomTom Traffic Flow API"
            }
        )

    _check_and_increment_tomtom_quota()
    url = f"https://api.tomtom.com/traffic/map/4/tile/flow/relative0/{z}/{x}/{y}.png"
    try:
        async with httpx.AsyncClient(timeout=8.0) as client:
            resp = await client.get(url, params={"key": settings.TOMTOM_API_KEY})
            if resp.status_code == 200:
                return Response(content=resp.content, media_type="image/png")
            raise HTTPException(status_code=502, detail="Traffic tile provider returned an error")
    except httpx.RequestError:
        raise HTTPException(status_code=502, detail="Upstream traffic tile provider unreachable")

@router.get("/incidents", response_model=TrafficIncidentsResponse)
async def get_traffic_incidents(
    bbox: str = Query(..., description="minLon,minLat,maxLon,maxLat"),
    db: Session = Depends(get_db),
    _=Depends(verify_api_key)
):
    if not BBOX_REGEX.match(bbox.strip()):
        raise HTTPException(status_code=400, detail="Invalid bbox format. Expected minLon,minLat,maxLon,maxLat")

    if not settings.TOMTOM_API_KEY:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail={
                "error": "CREDENTIALS_NOT_CONFIGURED",
                "message": "TomTom Traffic Incidents API key is not configured.",
                "provider": "TomTom Traffic Incidents API"
            }
        )

    cache_key = f"traffic:incidents:{bbox.strip()}"
    cached = get_cached_response(db, cache_key)
    if cached is not None:
        return cached

    _check_and_increment_tomtom_quota()
    url = "https://api.tomtom.com/traffic/services/5/incidentDetails"
    params = {
        "key": settings.TOMTOM_API_KEY,
        "bbox": bbox.strip(),
        "fields": "{incidents{type,geometry{type,coordinates},properties{iconCategory,magnitudeOfDelay,events{description}}}}"
    }

    try:
        async with httpx.AsyncClient(timeout=8.0) as client:
            resp = await client.get(url, params=params)
            if resp.status_code != 200:
                raise HTTPException(status_code=502, detail="Traffic incidents provider returned an error")
            data = resp.json()
    except httpx.RequestError:
        raise HTTPException(status_code=502, detail="Upstream traffic incidents provider unreachable")

    incidents = []
    for inc in data.get("incidents", []):
        props = inc.get("properties", {})
        events = props.get("events", [{}])
        geom = inc.get("geometry", {})
        coords = geom.get("coordinates", [0, 0])
        if coords and isinstance(coords[0], list):
            coords = coords[0]

        incidents.append({
            "id": str(inc.get("id", "inc")),
            "description": events[0].get("description", "Traffic delay"),
            "severity": str(props.get("magnitudeOfDelay", "moderate")),
            "delay_seconds": int(props.get("delay", 0)),
            "coordinates": coords
        })

    result = {
        "incidents": incidents,
        "bbox": bbox.strip(),
        "provider": "TomTom Traffic API"
    }
    set_cached_response(db, cache_key, "traffic", result, settings.CACHE_TTL_TRAFFIC_SECONDS)
    return result

