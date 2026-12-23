package ru.urfu.exchangeProject.service.impl;

import org.springframework.core.io.Resource;
import org.springframework.core.io.UrlResource;
import org.springframework.stereotype.Service;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.web.multipart.MultipartFile;
import ru.urfu.exchangeProject.exception.customEx.news.FileInvalidException;
import ru.urfu.exchangeProject.exception.globalEx.NotFoundException;
import ru.urfu.exchangeProject.service.FileService;

import javax.imageio.ImageIO;
import javax.imageio.ImageReader;
import javax.imageio.stream.ImageInputStream;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.net.MalformedURLException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.Iterator;
import java.util.Locale;
import java.util.UUID;

@Service
public class FileServiceImpl implements FileService {

    private static final Logger logger = LoggerFactory.getLogger(FileServiceImpl.class);
    private final Set<String> pendingDeletes = ConcurrentHashMap.newKeySet();
    private static final long MAX_FILE_SIZE = 10 * 1024 * 1024;
    public final String uploadDir = System.getProperty("user.dir") + File.separator + "uploads";

    public FileServiceImpl() {
        try {
            Files.createDirectories(Paths.get(uploadDir));
        } catch (IOException e) {
            throw new RuntimeException("Не удалось создать директорию для загрузки файлов", e);
        }
    }

    @Override
    public String save(MultipartFile file) {
        return save(file, false, false);
    }

    @Override
    public String savePrivate(MultipartFile file) {
        return save(file, true, false);
    }

    @Override
    public String saveChatImage(MultipartFile file) {
        return save(file, true, true);
    }

    private String save(MultipartFile file, boolean privateFile, boolean chatImage) {
        if (file == null) {
            return null;
        }

        if (file.isEmpty() || file.getSize() > (chatImage ? 8 * 1024 * 1024 : MAX_FILE_SIZE)) {
            throw new FileInvalidException();
        }

        String extension = chatImage && isWebp(file) ? "webp" : validateImage(file);

        try {
            Path uploadPath = Paths.get(uploadDir);
            Files.createDirectories(uploadPath);

            String fileName = (privateFile ? "private-" : "") + UUID.randomUUID() + "." + extension;
            Path targetPath = uploadPath.resolve(fileName);

            try (InputStream inputStream = file.getInputStream()) {
                Files.copy(inputStream, targetPath);
            } catch (IOException e) {
                deleteNow(fileName);
                throw e;
            }
            if (TransactionSynchronizationManager.isSynchronizationActive()) {
                TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                    @Override
                    public void afterCompletion(int status) {
                        if (status == STATUS_ROLLED_BACK) {
                            deleteNow(fileName);
                        }
                    }
                });
            }
            return fileName;

        } catch (IOException e) {
            throw new RuntimeException("Ошибка при сохранении файла", e);
        }
    }

    private boolean isWebp(MultipartFile file) {
        try (InputStream input = file.getInputStream()) {
            byte[] data = input.readNBytes(8 * 1024 * 1024 + 1);
            if (data.length < 20 || !new String(data, 0, 4, java.nio.charset.StandardCharsets.US_ASCII).equals("RIFF")
                    || !new String(data, 8, 4, java.nio.charset.StandardCharsets.US_ASCII).equals("WEBP")) return false;
            java.nio.ByteBuffer buffer = java.nio.ByteBuffer.wrap(data).order(java.nio.ByteOrder.LITTLE_ENDIAN);
            if (Integer.toUnsignedLong(buffer.getInt(4)) != data.length - 8L) throw new FileInvalidException();
            boolean image = false;
            int position = 12;
            while (position + 8 <= data.length) {
                String chunk = new String(data, position, 4, java.nio.charset.StandardCharsets.US_ASCII);
                long size = Integer.toUnsignedLong(buffer.getInt(position + 4));
                long end = position + 8L + size + (size % 2);
                if (end > data.length) throw new FileInvalidException();
                int start = position + 8;
                if (chunk.equals("VP8 ") && size >= 10 && data[start + 3] == (byte) 0x9d && data[start + 4] == 1 && data[start + 5] == 0x2a) image = true;
                if (chunk.equals("VP8L") && size >= 5 && data[start] == 0x2f) image = true;
                position = (int) end;
            }
            if (!image || position != data.length) throw new FileInvalidException();
            return true;
        } catch (IOException e) {
            throw new FileInvalidException();
        }
    }

    private String validateImage(MultipartFile file) {
        try (
                InputStream inputStream = file.getInputStream();
                ImageInputStream imageInputStream = ImageIO.createImageInputStream(inputStream)
        ) {
            if (imageInputStream == null) {
                throw new FileInvalidException();
            }

            Iterator<ImageReader> readers = ImageIO.getImageReaders(imageInputStream);
            if (!readers.hasNext()) {
                throw new FileInvalidException();
            }

            ImageReader reader = readers.next();
            try {
                reader.setInput(imageInputStream, false, true);
                String format = reader.getFormatName()
                        .toLowerCase(Locale.ROOT);
                if (!format.equals("jpeg") && !format.equals("jpg") && !format.equals("png")) {
                    throw new FileInvalidException();
                }
                if (reader.getWidth(0) <= 0 || reader.getHeight(0) <= 0) {
                    throw new FileInvalidException();
                }
                if (reader.read(0) == null) {
                    throw new FileInvalidException();
                }
                return format.equals("png") ? "png" : "jpg";
            } finally {
                reader.dispose();
            }

        } catch (IOException e) {
            throw new FileInvalidException();
        }
    }

    @Override
    public void delete(String fileName) {
        if (fileName == null || fileName.isEmpty()) {
            return;
        }
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    deleteNow(fileName);
                }
            });
        } else {
            deleteNow(fileName);
        }
    }

    private void deleteNow(String fileName) {
        Path directory = Paths.get(uploadDir).toAbsolutePath().normalize();
        Path target = directory.resolve(fileName).normalize();
        if (!directory.equals(target.getParent())) {
            return;
        }
        try {
            Files.deleteIfExists(target);
            pendingDeletes.remove(fileName);
        } catch (IOException e) {
            pendingDeletes.add(fileName);
            logger.warn("Не удалось удалить файл, запланирована повторная очистка: {}", fileName);
        }
    }

    @Scheduled(fixedDelay = 60000)
    public void retryPendingDeletes() {
        for (String fileName : pendingDeletes) {
            deleteNow(fileName);
        }
    }

    @Override
    public Resource getFileResource(String fileTitle)
            throws MalformedURLException, NotFoundException {

        if (fileTitle.startsWith("private-")) throw new NotFoundException("Файл не найден");
        return resolveResource(fileTitle);
    }

    @Override
    public Resource getPrivateResource(String fileTitle) throws MalformedURLException, NotFoundException {
        if (!fileTitle.startsWith("private-")) throw new NotFoundException("Файл не найден");
        return resolveResource(fileTitle);
    }

    private Resource resolveResource(String fileTitle) throws MalformedURLException, NotFoundException {
        Path path = Paths.get(uploadDir).toAbsolutePath().normalize();
        Path normalizedPath = path.resolve(fileTitle).normalize();

        if (!path.equals(normalizedPath.getParent())) {
            throw new FileInvalidException();
        }

        Resource resource = new UrlResource(normalizedPath.toUri());

        if (!resource.exists() || !resource.isReadable()) {
            throw new NotFoundException("Файл не найден");
        }

        return resource;
    }
}