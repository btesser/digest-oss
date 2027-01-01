export async function preparePhoto(file: File): Promise<File> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file),
      img = new Image();
    img.onload = () => {
      try {
        const ratio = Math.min(1, 1600 / Math.max(img.width, img.height));
        const c = document.createElement("canvas");
        c.width = Math.round(img.width * ratio);
        c.height = Math.round(img.height * ratio);
        const ctx = c.getContext("2d");
        if (!ctx) throw new Error("Photo processing unavailable");
        ctx.drawImage(img, 0, 0, c.width, c.height);
        c.toBlob(
          (blob) => {
            URL.revokeObjectURL(url);
            if (blob) resolve(new File([blob], "journal-photo.jpg", { type: "image/jpeg" }));
            else reject(new Error("Please choose a JPEG photo."));
          },
          "image/jpeg",
          0.86,
        );
      } catch (e) {
        URL.revokeObjectURL(url);
        reject(e);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("This photo couldn’t be opened. Try a JPEG or a new camera photo."));
    };
    img.src = url;
  });
}
