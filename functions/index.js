const {setGlobalOptions} = require("firebase-functions/v2");
const {onObjectFinalized} = require("firebase-functions/v2/storage");
const logger = require("firebase-functions/logger");
const admin = require("firebase-admin");
const sharp = require("sharp");
const path = require("path");
const os = require("os");
const fs = require("fs");

admin.initializeApp();
setGlobalOptions({maxInstances: 10});

exports.resizeImage = onObjectFinalized(
    {
      region: "us-central1",
    },
    async (event) => {
      const object = event.data;

      const filePath = object.name;
      const contentType = object.contentType;

      if (!filePath || !contentType) return;

      // Solo imágenes
      if (!contentType.startsWith("image/")) {
        logger.log("No es imagen.");
        return;
      }

      // SOLO imágenes dentro de la carpeta users
      if (!filePath.startsWith("users/")) {
        logger.log("No pertenece a la carpeta users.");
        return;
      }

      // Evitar loop
      if (object.metadata && object.metadata.optimized === "true") {
        logger.log("Ya optimizada.");
        return;
      }

      const fileSize = parseInt(object.size, 10);

      // No tocar si pesa menos de 45KB
      if (fileSize < 45 * 1024) {
        logger.log("Menor a 45KB, no se optimiza.");
        return;
      }

      const bucket = admin.storage().bucket(object.bucket);
      const fileName = path.basename(filePath);

      const tempFilePath = path.join(os.tmpdir(), fileName);
      const optimizedTempPath = path.join(os.tmpdir(), "optimized-" + fileName);

      try {
      // Descargar original
        await bucket.file(filePath).download({
          destination: tempFilePath,
        });

        // Optimizar (sin recortar, sin deformar)
        await sharp(tempFilePath)
            .resize({
              width: 800,
              withoutEnlargement: true,
            })
            .jpeg({
              quality: 70,
              mozjpeg: true,
            })
            .toFile(optimizedTempPath);

        // Subir reemplazando el original
        await bucket.upload(optimizedTempPath, {
          destination: filePath,
          metadata: {
            contentType: "image/jpeg",
            metadata: {
              optimized: "true",
            },
            cacheControl: "public,max-age=31536000",
          },
        });

        logger.log("Imagen optimizada correctamente.");
      } catch (error) {
        logger.error("Error procesando imagen:", error);
      }

      // Limpiar temporales
      if (fs.existsSync(tempFilePath)) fs.unlinkSync(tempFilePath);
      if (fs.existsSync(optimizedTempPath)) fs.unlinkSync(optimizedTempPath);
    },
);
