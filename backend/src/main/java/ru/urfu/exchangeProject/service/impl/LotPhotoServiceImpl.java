package ru.urfu.exchangeProject.service.impl;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;
import ru.urfu.exchangeProject.exception.customEx.news.LotPhotoNotFoundException;
import ru.urfu.exchangeProject.model.lot.Lot;
import ru.urfu.exchangeProject.model.lot.LotPhoto;
import ru.urfu.exchangeProject.repository.LotPhotoDataRepository;
import ru.urfu.exchangeProject.service.FileService;
import ru.urfu.exchangeProject.service.LotPhotoService;

import java.time.Instant;
import java.util.List;

@Service
public class LotPhotoServiceImpl implements LotPhotoService {

    private final LotPhotoDataRepository lotPhotoDataRepository;
    private final FileService fileService;
    private final ru.urfu.exchangeProject.repository.OfferRepository offerRepository;

    @Autowired
    public LotPhotoServiceImpl(
            LotPhotoDataRepository lotPhotoDataRepository,
            FileService fileService, ru.urfu.exchangeProject.repository.OfferRepository offerRepository
    ) {
        this.lotPhotoDataRepository = lotPhotoDataRepository;
        this.fileService = fileService;
        this.offerRepository = offerRepository;
    }

    @Transactional(readOnly = true)
    @Override
    public LotPhoto getById(long id) throws LotPhotoNotFoundException {
        return lotPhotoDataRepository.findById(id)
                .orElseThrow(() -> new LotPhotoNotFoundException("Фото не найдено"));
    }

    @Transactional
    @Override
    public LotPhoto create(Lot lot, MultipartFile photo){
        LotPhoto lotPhoto = new LotPhoto();
        lotPhoto.setLot(lot);
        lotPhoto.setCreatedAt(Instant.now());

        String fileName = fileService.save(photo);
        lotPhoto.setName(fileName);

        LotPhoto savedPhoto = lotPhotoDataRepository.save(lotPhoto);
        lot.getLotPhotoDataList().add(savedPhoto);
        return savedPhoto;
    }

    @Transactional
    @Override
    public void delete(LotPhoto lotPhoto){
        lotPhotoDataRepository.delete(lotPhoto);
        if (offerRepository.countSnapshotPhoto(lotPhoto.getName()) == 0) fileService.delete(lotPhoto.getName());
    }
}
