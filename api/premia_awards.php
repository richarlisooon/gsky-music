<?php
// Общие описания для профиля, ленты, уведомлений и наград за достижения.
const PREMIA_AWARDS = [
    'cover'    => ['Лучшая обложка 2026', 'Обложка года'],
    'freshman' => ['Лучший фрешмен 2026', 'Фрешмен года'],
    'artist'   => ['Лучший артист 2026', 'Артист года'],
    'album'    => ['Лучший альбом 2026', 'Альбом года'],
    'track'    => ['Лучший трек 2026', 'Трек года'],
];

function premia_award_key(string $category): string {
    return "award_best_{$category}_2026";
}

function premia_achievements(): array {
    $awards = [];
    foreach (PREMIA_AWARDS as $category => [$name, $title]) {
        $awards[premia_award_key($category)] = [
            'name' => $name, 'desc' => "Победа в номинации «{$title}» на премии G-SKY MUSIC 2026",
            'rarity' => 'legendary', 'is_award' => true,
        ];
    }
    return $awards;
}
