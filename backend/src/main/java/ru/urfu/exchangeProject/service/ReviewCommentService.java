package ru.urfu.exchangeProject.service;

import ru.urfu.exchangeProject.model.review.Review;
import ru.urfu.exchangeProject.model.review.ReviewComment;
import ru.urfu.exchangeProject.model.user.User;

public interface ReviewCommentService {
    ReviewComment createComment(User author, Review review, String text);
}
