package ru.urfu.exchangeProject.service.impl;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import ru.urfu.exchangeProject.model.review.Review;
import ru.urfu.exchangeProject.model.review.ReviewComment;
import ru.urfu.exchangeProject.model.user.User;
import ru.urfu.exchangeProject.repository.ReviewCommentRepository;
import ru.urfu.exchangeProject.service.ReviewCommentService;

import java.time.Instant;

@Service
public class ReviewCommentServiceImpl implements ReviewCommentService {

    private final ReviewCommentRepository reviewCommentRepository;

    @Autowired
    public ReviewCommentServiceImpl(ReviewCommentRepository reviewCommentRepository) {
        this.reviewCommentRepository = reviewCommentRepository;
    }

    @Transactional
    @Override
    public ReviewComment createComment(User author, Review review, String text){
        ReviewComment reviewComment = new ReviewComment();
        reviewComment.setAuthor(author);
        reviewComment.setCreatedAt(Instant.now());
        reviewComment.setReview(review);
        reviewComment.setText(text);
        return reviewCommentRepository.save(reviewComment);
    }
}
