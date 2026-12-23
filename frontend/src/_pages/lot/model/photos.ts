import type { Lot } from "@/src/entities/lot";

export type LotPhotoSelection =
  | { kind: "existing"; key: string; photo: Lot["photos"][number] }
  | { kind: "file"; key: string; file: File };
export function initialPhotos(lot: Lot | null): LotPhotoSelection[] {
  return [...(lot?.photos ?? [])]
    .map((photo) => ({ kind: "existing", key: `${photo.id}:${photo.name}`, photo }));
}
export function photosChanged(lot: Lot, selection: LotPhotoSelection[]): boolean {
  const original = lot.photos;

  return (
    original.length !== selection.length ||
    selection.some(
      (item, index) => item.kind === "file" || item.photo.name !== original[index]?.name,
    )
  );
}
