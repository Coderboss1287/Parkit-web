import re
import httpx
from fastapi import APIRouter, Depends, Path, Query, HTTPException, status
from fastapi.responses import Response
from sqlalchemy.orm import Session
from app.database import get_db
from app.cache import get_cached_response, set_cached_response, check_and_increment_tomtom_quota
from app.security import verify_api_key
from app.schemas import TrafficIncidentsResponse
from app.config import settings

router = APIRouter(prefix="/v1/traffic", tags=["Live Traffic Engine (TomTom Adapter)"])

BBOX_REGEX = re.compile(r"^-?\d+(?:\.\d+)?,-?\d+(?:\.\d+)?,-?\d+(?:\.\d+)?,-?\d+(?:\.\d+)?$")


@router.get("/flow/{z}/{x}/{y}")
async def get_traffic_flow_tile(
    z: int = Path(..., ge=0, le=22),
    x: int = Path(..., ge=0, le=4194303),
    y: int = Path(..., ge=0, le=4194303),
    _=Depends(verify_api_key)
):
    max_tile_index = (1 << z) - 1
    if x > max_tile_index or y > max_tile_index:
        raise HTTPException(status_code=400, detail="Tile coordinates out of range for zoom level")
    if not settings.TOMTOM_API_KEY:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail={
                "error": "CREDENTIALS_NOT_CONFIGURED",
                "message": "TomTom Traffic Flow API key is not configured.",
                "provider": "TomTom Traffic Flow API"
            }
        )

    check_and_increment_tomtom_quota(settings.MAX_TOMTOM_REQUESTS_PER_DAY)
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
    clean_bbox = bbox.strip()
    if not BBOX_REGEX.match(clean_bbox):
        raise HTTPException(status_code=400, detail="Invalid bbox format. Expected minLon,minLat,maxLon,maxLat")

    min_lon, min_lat, max_lon, max_lat = [float(part) for part in clean_bbox.split(",")]
    if not (-180.0 <= min_lon < max_lon <= 180.0 and -90.0 <= min_lat < max_lat <= 90.0):
        raise HTTPException(status_code=400, detail="Bounding box coordinates out of valid geographic bounds")
    if (max_lon - min_lon) > 10.0 or (max_lat - min_lat) > 10.0:
        raise HTTPException(status_code=400, detail="Bounding box span cannot exceed 10 degrees")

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

    check_and_increment_tomtom_quota(settings.MAX_TOMTOM_REQUESTS_PER_DAY)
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

