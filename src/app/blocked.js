// Engellenen kişiler: yorumlarda engellediğin kullanıcılar; engeli buradan kaldırırsın.
import { useCallback, useState } from 'react';
import { ActivityIndicator } from 'react-native';
import { useFocusEffect } from 'expo-router';

import { colors, space } from '../theme';
import { fetchBlockedUsers, unblockUser } from '../lib/journal';
import { confirm } from '../lib/confirm';
import { toast } from '../lib/toast';
import { Button, EmptyState, ListGroup, ListRow, Screen, ScreenHeader, haptic } from '../components/ui';
import { t } from '../i18n';

export default function BlockedUsers() {
  const [list, setList] = useState(null); // null = yükleniyor
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(null);

  const load = useCallback(async () => {
    setFailed(false);
    const res = await fetchBlockedUsers();
    if (!res) {
      setFailed(true);
      setList((l) => l ?? []);
      return;
    }
    setList(res);
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const unblock = async (u) => {
    const ok = await confirm({
      title: t('{name} engeli kaldırılsın mı?', { name: u.name }),
      message: t('Bu kişinin yorumlarını yeniden görürsün.'),
      confirmText: t('Engeli kaldır'),
      icon: 'shield-check',
    });
    if (!ok) return;
    setBusy(u.id);
    const done = await unblockUser(u.id);
    setBusy(null);
    if (!done) return toast.error(t('Engel kaldırılamadı'), t('İnternet bağlantını kontrol edip tekrar dene.'));
    haptic('success');
    setList((l) => (l || []).filter((x) => x.id !== u.id));
    toast.success(t('Engel kaldırıldı'));
  };

  return (
    <Screen title={t('Engellenen kişiler')} header={<ScreenHeader title={t('Engellenen kişiler')} />}>
      {list === null ? (
        <ActivityIndicator color={colors.primary} style={{ marginTop: space.xl }} />
      ) : !list.length ? (
        <EmptyState
          icon="user-x"
          title={failed ? t('Liste yüklenemedi') : t('Kimseyi engellemedin')}
          body={failed ? t('İnternet bağlantını kontrol edip tekrar dene.') : t('Yorumlarda bir kişiyi engellediğinde burada görünür; engeli buradan kaldırabilirsin.')}
          action={failed ? t('Tekrar dene') : undefined}
          onAction={failed ? load : undefined}
        />
      ) : (
        <ListGroup
          style={{ marginTop: space.md }}
          footer={t('Engellediğin kişilerin yorumları ve yanıtları sana gösterilmez. Onlar engellendiklerini görmez.')}
        >
          {list.map((u) => (
            <ListRow
              key={u.id}
              icon="user-x"
              title={u.name || t('Serenity üyesi')}
              right={
                busy === u.id ? (
                  <ActivityIndicator color={colors.primary} />
                ) : (
                  <Button title={t('Engeli kaldır')} variant="secondary" small onPress={() => unblock(u)} />
                )
              }
            />
          ))}
        </ListGroup>
      )}
    </Screen>
  );
}
