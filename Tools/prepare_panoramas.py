"""Prepare the 2:1 JPEGs and shared panorama catalog for RealityKit and Three.js."""
import argparse
import json
from pathlib import Path

from PIL import Image

# Keep the original location names in the photo captions when an album spans sites.
ALBUMS = {
    "fish-garden": ("花港观鱼", [
        ("花港观鱼1", "花港观鱼 1", "Viewing Fish at Flower Harbor 1"),
        ("花港观鱼2", "花港观鱼 2", "Viewing Fish at Flower Harbor 2"),
    ]),
    "lotus-garden": ("曲院风荷", [
        ("1_曲院风荷", "曲院风荷", "Lotus at Quyuan Garden"),
        ("1_西湖荷花", "西湖荷花", "West Lake Lotuses"),
        ("8_观景荷花", "观景荷花", "Lotus Viewing Area"),
        ("9_孤山荷区", "孤山荷区", "Gushan Lotus Beds"),
    ]),
    "nanping": ("南屏晚钟", [
        ("1_净慈寺山门", "净慈寺山门", "Jingci Temple Gate"),
        ("2_南屏晚钟碑亭", "南屏晚钟碑亭", "Nanping Evening Bell Stele Pavilion"),
    ]),
    "baochu": ("保俶塔", [
        ("保俶塔1", "保俶塔 1", "Baochu Pagoda 1"),
        ("保俶塔2", "保俶塔 2", "Baochu Pagoda 2"),
    ]),
    "su-causeway": ("苏堤春晓", [
        ("11_苏堤春晓碑亭", "苏堤春晓碑亭", "Spring Dawn at Su Causeway Stele Pavilion"),
        ("1_20170526_西湖_楼外楼全景图(B)", "楼外楼", "Louwailou Restaurant"),
    ]),
    "bai-causeway": ("平湖秋月", [
        ("26_平湖秋月栈桥", "平湖秋月栈桥", "Autumn Moon over the Calm Lake Boardwalk"),
        ("27_平湖秋月碑亭", "平湖秋月碑亭", "Autumn Moon over the Calm Lake Stele Pavilion"),
        ("28_平湖秋月茶楼", "平湖秋月茶楼", "Autumn Moon over the Calm Lake Teahouse"),
        ("29_月波亭", "月波亭", "Yuebo Pavilion"),
    ]),
    "santan": ("三潭映月", [
        ("三潭映月1", "三潭印月 1", "Three Pools Mirroring the Moon 1"),
        ("三潭印月2", "三潭印月 2", "Three Pools Mirroring the Moon 2"),
        ("三潭映月3", "三潭印月 3", "Three Pools Mirroring the Moon 3"),
        ("三潭映月4", "三潭印月 4", "Three Pools Mirroring the Moon 4"),
    ]),
    "broken-bridge": ("断桥残雪", [
        ("断桥残雪1", "断桥残雪 1", "Lingering Snow on Broken Bridge 1"),
        ("断桥残雪2", "断桥残雪 2", "Lingering Snow on Broken Bridge 2"),
    ]),
    "leifeng": ("雷锋夕照", [
        ("1_雷峰夕照全景", "雷峰夕照", "Leifeng Pagoda at Sunset"),
        ("11_雷峰塔东南门", "雷峰塔东南门", "Leifeng Pagoda Southeast Gate"),
        ("12_雷峰塔南门", "雷峰塔南门", "Leifeng Pagoda South Gate"),
        ("雷峰塔1", "雷峰塔 1", "Leifeng Pagoda 1"),
        ("雷峰塔2", "雷峰塔 2", "Leifeng Pagoda 2"),
        ("雷峰塔3", "雷峰塔 3", "Leifeng Pagoda 3"),
    ]),
    "willows": ("柳浪闻莺", [
        ("柳浪闻莺", "柳浪闻莺 1", "Orioles Singing in the Willows 1"),
        ("柳浪闻莺2", "柳浪闻莺 2", "Orioles Singing in the Willows 2"),
    ]),
}

SITES = {
    "lingyin": ("灵隐寺", "Lingyin Temple"),
    "fish-garden": ("花港观鱼", "Viewing Fish at Flower Harbor"),
    "lotus-garden": ("曲院风荷", "Lotus at Quyuan Garden"),
    "nanping": ("南屏晚钟", "Evening Bell at Nanping Hill"),
    "baochu": ("保俶塔", "Baochu Pagoda"),
    "su-causeway": ("苏堤", "Su Causeway"),
    "ruangongdun": ("阮公墩", "Ruangongdun Island"),
    "gushan": ("孤山", "Gushan Island"),
    "bai-causeway": ("白堤", "Bai Causeway"),
    "santan": ("三潭印月", "Three Pools Mirroring the Moon"),
    "huxinting": ("湖心亭", "Mid-Lake Pavilion"),
    "xiaoyingzhou": ("小瀛洲", "Xiaoyingzhou Island"),
    "broken-bridge": ("断桥", "Broken Bridge"),
    "leifeng": ("雷峰塔", "Leifeng Pagoda"),
    "willows": ("柳浪闻莺", "Orioles Singing in the Willows"),
}

MAX_WIDTH = 8192
# The supplied files include original images over 200 megapixels.
Image.MAX_IMAGE_PIXELS = 215_000_000


def prepare_image(original: Path, output: Path) -> None:
    with Image.open(original) as image:
        if abs(image.width - 2 * image.height) > 2 or image.width * image.height > Image.MAX_IMAGE_PIXELS:
            raise ValueError(f"Unexpected panorama dimensions {image.size}: {original}")
        width = min(MAX_WIDTH, 2 * image.height, image.width)
        width -= width % 2
        size = (width, width // 2)
        image.draft("RGB", size)
        rendered = image.convert("RGB").resize(size, Image.Resampling.LANCZOS)
        temp = output.with_suffix(".tmp")
        rendered.save(temp, "JPEG", quality=86, icc_profile=image.info.get("icc_profile"))
        temp.replace(output)


def prepare_lingyin(web: Path) -> list[dict[str, str | float]]:
    filename = "panoramas/lingyin-01.jpg"
    prepare_image(web.parent / "360Images" / "LingYinShi.jpg", web / filename)
    return [{
        "file": filename, "title": "灵隐寺全景", "titleEn": "Lingyin Temple Panorama", "heading": 0.5,
    }]


def prepare(source: Path, web: Path) -> None:
    (web / "panoramas").mkdir(exist_ok=True)
    photos = {}
    for site, (folder, files) in ALBUMS.items():
        photos[site] = []
        for number, (stem, title, title_en) in enumerate(files, 1):
            original = source / folder / f"{stem}.jpg"
            filename = f"panoramas/{site}-{number:02d}.jpg"
            output = web / filename
            prepare_image(original, output)
            photos[site].append({
                "file": filename, "title": title, "titleEn": title_en,
                "heading": 0.365 if site == "santan" and number == 4 else 0.5,
            })
            print(filename, flush=True)

    photos["lingyin"] = prepare_lingyin(web)
    photos["gushan"] = [photos["lotus-garden"][3], photos["su-causeway"][1]]
    photos["xiaoyingzhou"] = photos["santan"]
    catalog = {"sites": [
        {"id": site, "name": name, "nameEn": name_en, "photos": photos.get(site, [])}
        for site, (name, name_en) in SITES.items()
    ]}
    temp = web / "panoramas.json.tmp"
    temp.write_text(json.dumps(catalog, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    temp.replace(web / "panoramas.json")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path, help="西湖全景图 folder containing the original albums")
    args = parser.parse_args()
    prepare(args.source, Path(__file__).resolve().parents[1] / "WestLake" / "Web")
