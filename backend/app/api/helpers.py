from pathlib import Path
from backend.app.models.analysis import ImageAsset
from backend.app.schemas.analysis import ImageMetadata


def asset_to_metadata(asset: ImageAsset) -> ImageMetadata:
    return ImageMetadata(
        id=asset.id,
        filename=asset.original_filename,
        width=asset.width or 0,
        height=asset.height or 0,
        channels=asset.channels or 3,
        file_size_bytes=asset.file_size_bytes,
        modality=asset.modality or "OPTICAL",
        url=f"/static/uploads/{Path(asset.file_path).name}",
        source=asset.source or "upload",
        raster_path=asset.raster_path,
        crs=asset.crs,
        bounds=asset.bounds,
        band_names=asset.band_names,
        gsd_m=asset.gsd_m,
        acquired_at=asset.acquired_at,
        cloud_cover=asset.cloud_cover,
        stac_item_id=asset.stac_item_id,
        stac_collection=asset.stac_collection,
    )
