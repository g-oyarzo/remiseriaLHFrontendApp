import { Tabs } from 'expo-router/js-tabs';

import { BarraPestanas } from '@/components/navegacion';

export default function PestanasCliente() {
  return (
    <Tabs screenOptions={{ headerShown: false }} tabBar={(props) => <BarraPestanas {...props} />}>
      <Tabs.Screen name="index" options={{ title: 'Inicio' }} />
      <Tabs.Screen name="viajes" options={{ title: 'Viajes' }} />
      <Tabs.Screen name="perfil" options={{ title: 'Perfil' }} />
    </Tabs>
  );
}
