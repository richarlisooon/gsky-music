<?php
// Награды монетами за достижения. Единый источник правды для
// get_achievements.php (показ кнопки) и coins.php (action=claim_achievement).
require_once __DIR__ . '/achievement_meta.php';

function achievement_reward_by_rarity(string $rarity): int {
    $map = ['bronze' => 100, 'silver' => 200, 'gold' => 300, 'legendary' => 500];
    return $map[$rarity] ?? 0;
}

/**
 * Сколько монет положено за достижение (0 — награды нет).
 * Без награды: секретные и «живые» рейтинговые награды (считаются на лету и
 * не хранятся в user_achievements, поэтому их получение нельзя подтвердить).
 * Если $rarity не передан — берётся из achievement_meta.php (так делает claim).
 */
function achievement_reward_for_key(string $key, string $rarity = ''): int {
    static $noReward = ['award_top1', 'award_top5', 'award_gold80'];
    if (in_array($key, $noReward, true)) return 0;
    if ($rarity === '') {
        $meta = get_achievement_meta($key);
        if (($meta['name'] ?? $key) === $key) return 0; // неизвестный ключ
        $rarity = $meta['rarity'] ?? '';
    }
    return achievement_reward_by_rarity($rarity);
}
