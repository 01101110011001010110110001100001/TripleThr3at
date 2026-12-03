from pathlib import Path
import os

source = Path("datasets/hockey-puck")
destination = Path("datasets/puck-only")

for split in ["train", "valid", "test"]:

    images = destination / split / "images"
    labels = destination / split / "labels"

    images.mkdir(parents=True, exist_ok=True)
    labels.mkdir(parents=True, exist_ok=True)

    count = 0

    for image in (source / split / "images").iterdir():

        if image.suffix.lower() not in [".jpg", ".jpeg", ".png"]:
            continue

        target = images / image.name

        if not target.exists():
            os.link(image, target)

        label = source / split / "labels" / (image.stem + ".txt")

        puck_labels = []

        if label.exists():

            for line in label.read_text().splitlines():

                parts = line.split()

                if parts and parts[0] == "1":

                    parts[0] = "0"
                    puck_labels.append(" ".join(parts))
                    count += 1

        (labels / (image.stem + ".txt")).write_text(
            "\n".join(puck_labels)
        )

    print(f"{split}: {count} puck annotations")

(destination / "data.yaml").write_text(
    f"""path: "{destination.resolve()}"
train: train/images
val: valid/images
test: test/images

nc: 1
names: ['puck']
"""
)

print("Puck-only dataset ready!")