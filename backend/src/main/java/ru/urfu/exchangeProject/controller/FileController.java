package ru.urfu.exchangeProject.controller;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.core.io.Resource;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import ru.urfu.exchangeProject.PathsConstants;
import ru.urfu.exchangeProject.service.FileService;

import java.nio.file.Files;

@Tag(name = "Управление файлами")
@SecurityRequirement(name = "bearerAuth")
@RestController
@RequestMapping(PathsConstants.ROOT + PathsConstants.FILES)
public class FileController {

    private final FileService fileService;
    private final ru.urfu.exchangeProject.repository.LotPhotoDataRepository lotPhotos;
    private final ru.urfu.exchangeProject.repository.OfferRepository offers;
    private final ru.urfu.exchangeProject.repository.UserRepository users;
    private final ru.urfu.exchangeProject.service.AuthService auth;

    @Autowired
    public FileController(FileService fileService, ru.urfu.exchangeProject.repository.LotPhotoDataRepository lotPhotos, ru.urfu.exchangeProject.repository.OfferRepository offers, ru.urfu.exchangeProject.repository.UserRepository users, ru.urfu.exchangeProject.service.AuthService auth) {
        this.fileService = fileService;
        this.lotPhotos = lotPhotos;
        this.offers = offers;
        this.users = users;
        this.auth = auth;
    }

    @Operation(description = "Получение изображения")
    @GetMapping("/image/{imageFileTitle}")
    public ResponseEntity<Resource> getImageFile(
            @PathVariable("imageFileTitle") String imageFileTitle
    ) throws Exception {
        var photo = lotPhotos.findByName(imageFileTitle).orElse(null);
        boolean publicPhoto = photo != null && (photo.getLot().getStatus() == ru.urfu.exchangeProject.model.lot.LotStatus.ACTIVE || photo.getLot().getStatus() == ru.urfu.exchangeProject.model.lot.LotStatus.ARCHIVED) && photo.getLot().getUser().getStatus() != ru.urfu.exchangeProject.model.user.UserStatus.FROZEN;
        if (!publicPhoto && !users.existsByAvatarUrl(imageFileTitle)) {
            var user = auth.getAuthenticatedUser();
            boolean owner = photo != null && photo.getLot().getUser().getId().equals(user.getId());
            boolean admin = user.getRole() == ru.urfu.exchangeProject.model.user.Role.ADMIN && user.getStatus() != ru.urfu.exchangeProject.model.user.UserStatus.FROZEN;
            if (!owner && !admin && offers.countSnapshotPhotoForViewer(imageFileTitle, user.getId()) == 0) throw new ru.urfu.exchangeProject.exception.globalEx.ForbiddenException(ru.urfu.exchangeProject.dto.exceptions.ErrorCode.ACCESS_DENIED);
        }
        Resource resource = fileService.getFileResource(imageFileTitle);
        String contentType = Files.probeContentType(resource.getFile().toPath());
        if (contentType == null) {
            contentType = MediaType.APPLICATION_OCTET_STREAM_VALUE;
        }

        return ResponseEntity.ok()
                .contentType(MediaType.parseMediaType(contentType))
                .body(resource);
    }
}
