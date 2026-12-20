package ru.urfu.exchangeProject.utils;

import java.text.Normalizer;
import java.util.Locale;

public final class StringUtils {

    public static String normalizeString(String value){
        if (value == null) {
            return null;
        }

        return Normalizer.normalize(value, Normalizer.Form.NFC)
                .strip()
                .replaceAll("[\\s\\p{Z}]+", " ")
                .toLowerCase(Locale.ROOT);
    }
}
