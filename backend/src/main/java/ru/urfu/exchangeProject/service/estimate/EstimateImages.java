package ru.urfu.exchangeProject.service.estimate;

import org.springframework.stereotype.Component;
import org.springframework.web.multipart.MultipartFile;
import ru.urfu.exchangeProject.exception.customEx.news.BadRequestException;
import ru.urfu.exchangeProject.exception.customEx.news.FileInvalidException;
import ru.urfu.exchangeProject.service.FileService;

import javax.imageio.ImageIO;
import javax.imageio.ImageReader;
import javax.imageio.stream.ImageInputStream;
import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.Base64;
import java.util.List;
import java.util.Locale;

@Component
public class EstimateImages {
    private static final int MAX_BYTES = 10 * 1024 * 1024;
    private static final int MAX_DIMENSION = 1024;
    private static final long MAX_PIXELS = 80_000_000L;
    private final FileService files;

    public EstimateImages(FileService files) { this.files = files; }

    public List<String> prepare(List<String> storedNames, List<MultipartFile> uploads) {
        if (storedNames.size() + uploads.size() > 3) throw new BadRequestException();
        List<String> images = new ArrayList<>();
        for (String name : storedNames) {
            try (InputStream input = files.getFileResource(name).getInputStream()) {
                images.add(prepare(input));
            } catch (IOException | ru.urfu.exchangeProject.exception.globalEx.NotFoundException ex) {
                throw new FileInvalidException();
            }
        }
        for (MultipartFile upload : uploads) {
            if (upload.isEmpty() || upload.getSize() > MAX_BYTES) throw new FileInvalidException();
            try (InputStream input = upload.getInputStream()) {
                images.add(prepare(input));
            } catch (IOException ex) {
                throw new FileInvalidException();
            }
        }
        return List.copyOf(images);
    }

    private String prepare(InputStream input) throws IOException {
        byte[] raw = input.readNBytes(MAX_BYTES + 1);
        if (raw.length == 0 || raw.length > MAX_BYTES) throw new FileInvalidException();
        try (ImageInputStream stream = ImageIO.createImageInputStream(new java.io.ByteArrayInputStream(raw))) {
            if (stream == null) throw new FileInvalidException();
            var readers = ImageIO.getImageReaders(stream);
            if (!readers.hasNext()) throw new FileInvalidException();
            ImageReader reader = readers.next();
            try {
                reader.setInput(stream, true, true);
                String format = reader.getFormatName().toLowerCase(Locale.ROOT);
                if (!List.of("jpeg", "jpg", "png").contains(format)) throw new FileInvalidException();
                int width = reader.getWidth(0);
                int height = reader.getHeight(0);
                if (width <= 0 || height <= 0 || (long) width * height > MAX_PIXELS) throw new FileInvalidException();
                int subsampling = Math.max(1, Math.max(width, height) / MAX_DIMENSION);
                var options = reader.getDefaultReadParam();
                options.setSourceSubsampling(subsampling, subsampling, 0, 0);
                BufferedImage decoded = reader.read(0, options);
                if (decoded == null) throw new FileInvalidException();
                double scale = Math.min(1.0, (double) MAX_DIMENSION / Math.max(decoded.getWidth(), decoded.getHeight()));
                int scaledWidth = Math.max(1, (int) Math.round(decoded.getWidth() * scale));
                int scaledHeight = Math.max(1, (int) Math.round(decoded.getHeight() * scale));
                BufferedImage image = new BufferedImage(scaledWidth, scaledHeight, BufferedImage.TYPE_INT_RGB);
                Graphics2D graphics = image.createGraphics();
                try {
                    graphics.setColor(Color.WHITE);
                    graphics.fillRect(0, 0, scaledWidth, scaledHeight);
                    graphics.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BILINEAR);
                    graphics.drawImage(decoded, 0, 0, scaledWidth, scaledHeight, null);
                } finally {
                    graphics.dispose();
                    decoded.flush();
                }
                ByteArrayOutputStream output = new ByteArrayOutputStream();
                if (!ImageIO.write(image, "jpeg", output)) throw new FileInvalidException();
                image.flush();
                return "data:image/jpeg;base64," + Base64.getEncoder().encodeToString(output.toByteArray());
            } finally {
                reader.dispose();
            }
        }
    }
}
