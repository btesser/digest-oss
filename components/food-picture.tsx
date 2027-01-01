"use client";
import { digestPath } from "@/lib/digest-path";
import { useState } from "react";
import { profilePhoto, foodArt, type FoodProfile } from "@/lib/foods";

type Identity = Pick<FoodProfile, "name" | "photoId"> &
  Partial<Pick<FoodProfile, "brand" | "kind" | "productPhotoSource">>;
export function FoodPicture({ food, className }: { food: Identity; className?: string }) {
  const source = profilePhoto(food),
    [failed, setFailed] = useState<string | null>(null),
    fallback = failed === source;

  const catalogPhoto = !fallback && food.productPhotoSource?.photoId === food.photoId;
  return (
    <img
      className={className}
      src={digestPath(fallback ? `/food-art/${foodArt(food.name)}.svg` : source)}
      alt={
        fallback
          ? `${food.name} illustration`
          : catalogPhoto
            ? `${food.name} packaging`
            : food.photoId
              ? food.name
              : `${food.name} illustration`
      }
      data-product={catalogPhoto}
      title={catalogPhoto ? food.productPhotoSource?.credit || "Open Food Facts contributors" : undefined}
      onError={() => {
        if (!fallback) setFailed(source);
      }}
    />
  );
}
