package ru.urfu.exchangeProject.service;

import org.springframework.core.io.Resource;
import org.springframework.web.multipart.MultipartFile;
import ru.urfu.exchangeProject.exception.globalEx.NotFoundException;

import java.net.MalformedURLException;

public interface FileService {

    String save(MultipartFile file);
    String savePrivate(MultipartFile file);
    String saveChatImage(MultipartFile file);
    Resource getPrivateResource(String fileTitle) throws MalformedURLException, NotFoundException;

    void delete(String fileName);

    Resource getFileResource(String fileTitle) throws MalformedURLException, NotFoundException;
}
