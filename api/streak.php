<?php
/**
 * streak.php — единая логика стрика (серии дней подряд) + «Сохранение стрика».
 *
 * Стрик хранится в user_listen_stats (streak_days, last_active) и пересчитывается
 * лениво: при прослушивании (update_listen_stats.php) и при просмотре профиля
 * (get_profile_stats.php, achievement_checker.php). Чтобы правило пропуска дня
 * было одинаковым везде, оно вынесено сюда.
 *
 * Правило:
 *   • last_active — сегодня или вчера → стрик жив, ничего не меняем.
 *   • last_active — позавчера (пропущен ровно ОДИН день) и у пользователя есть
 *     «Сохранение стрика» → предмет списывается (users.shop_streak_saver = 1 → 0),
 *     last_active сдвигается на «вчера», стрик остаётся прежним. Если сегодня
 *     пользователь послушает музыку, стрик продолжится (+1) как обычно.
 *   • Пропущено два дня и больше, либо предмета нет → стрик сбрасывается в 0.
 *     Предмет в этом случае НЕ тратится (спасать уже нечего).
 *
 * Списание атомарное: UPDATE ... WHERE shop_streak_saver = 1 + проверка
 * affected_rows, поэтому параллельные запросы не спишут предмет дважды.
 */

require_once __DIR__ . '/config.php';

/**
 * Приводит стрик пользователя к актуальному состоянию.
 *
 * @return array{streak:int, last_active:?string, saver_used:bool}
 */
function streak_resolve(mysqli $db, int $userId): array {
    $result = ['streak' => 0, 'last_active' => null, 'saver_used' => false];
    if ($userId <= 0) return $result;

    ensure_shop_columns($db); // гарантирует колонку users.shop_streak_saver

    $streak = 0; $lastActive = null;
    $stmt = $db->prepare('SELECT streak_days, last_active FROM user_listen_stats WHERE user_id=?');
    $stmt->bind_param('i', $userId);
    $stmt->execute();
    $stmt->bind_result($streak, $lastActive);
    $found = $stmt->fetch();
    $stmt->close();

    if (!$found) return $result; // записи нет — стрика ещё не было

    $streak = (int)$streak;
    $result['streak'] = $streak;
    $result['last_active'] = $lastActive;

    $today        = date('Y-m-d');
    $yesterday    = date('Y-m-d', strtotime('-1 day'));
    $twoDaysAgo   = date('Y-m-d', strtotime('-2 day'));

    if ($lastActive === null || $lastActive === $today || $lastActive === $yesterday) {
        return $result; // стрик жив
    }

    // Пропущен ровно один день → пробуем потратить «Сохранение стрика»
    if ($lastActive === $twoDaysAgo && $streak > 0) {
        $use = $db->prepare('UPDATE users SET shop_streak_saver = 0 WHERE id = ? AND shop_streak_saver = 1');
        $use->bind_param('i', $userId);
        $use->execute();
        $consumed = ($use->affected_rows === 1);
        $use->close();

        if ($consumed) {
            $upd = $db->prepare('UPDATE user_listen_stats SET last_active = ? WHERE user_id = ?');
            $upd->bind_param('si', $yesterday, $userId);
            $upd->execute();
            $upd->close();

            $result['last_active'] = $yesterday;
            $result['saver_used']  = true;
            return $result;
        }
    }

    // Предмета нет или пропущено 2+ дня → стрик сгорел
    $reset = $db->prepare('UPDATE user_listen_stats SET streak_days = 0 WHERE user_id = ?');
    $reset->bind_param('i', $userId);
    $reset->execute();
    $reset->close();

    $result['streak'] = 0;
    return $result;
}
