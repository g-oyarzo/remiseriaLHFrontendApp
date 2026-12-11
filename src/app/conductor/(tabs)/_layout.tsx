import { Tabs } from 'expo-router/js-tabs';

import { BarraPestanas } from '@/components/navegacion';

// Referencia: DiseñoChofer/dashboard_del_conductor_funcional (Tablero, Viajes, Perfil).
const ICONOS_CHOFER = { index: 'grid-view', viajes: 'history', perfil: 'person-outline' } as const;

export default function PestanasConductor() {
  return (
    <Tabs screenOptions={{ headerShown: false }} tabBar={(props) => <BarraPestanas {...props} iconos={ICONOS_CHOFER} />}>
      <Tabs.Screen name="index" options={{ title: 'Tablero' }} />
      <Tabs.Screen name="viajes" options={{ title: 'Viajes' }} />
      <Tabs.Screen name="perfil" options={{ title: 'Perfil' }} />
    </Tabs>
  );
}
