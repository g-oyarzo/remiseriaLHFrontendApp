import { useInfiniteQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { claves } from '@/app-config/queryClient';
import { BannerConexion, Cargando, VistaError, VistaVacia } from '@/components/layout';
import { Boton, Chip, Texto } from '@/components/ui';
import { useCuenta } from '@/features/auth/session';
import { viajes, type FiltrosViajes } from '@/services/api/endpoints';
import { colors, spacing } from '@/theme/tokens';

import { FilaViaje } from './componentes';

type Filtro = 'todos' | 'reservas' | 'finalizados' | 'cancelados';

const FILTROS: Record<Filtro, { texto: string; params: FiltrosViajes }> = {
  todos: { texto: 'Todos', params: {} },
  reservas: { texto: 'Reservas', params: { tipo: 'programado' } },
  finalizados: { texto: 'Finalizados', params: { estado: 'finalizado' } },
  cancelados: { texto: 'Cancelados', params: { estado: 'cancelado' } },
};

/**
 * Historial de viajes (`GET /viajes`): el pasajero ve los suyos y el
 * conductor los que tuvo asignados. Solo datos permitidos por el backend
 * (la contraparte llega con nombre y apellido únicamente).
 */
export function HistorialViajes() {
  const cuenta = useCuenta();
  const [filtro, setFiltro] = useState<Filtro>('todos');
  const filtros = cuenta.rol === 'cliente' ? (Object.keys(FILTROS) as Filtro[]) : (['todos', 'finalizados', 'cancelados'] as Filtro[]);

  const consulta = useInfiniteQuery({
    queryKey: claves.viajes(filtro),
    initialPageParam: 1,
    queryFn: ({ pageParam }) => viajes.listar({ ...FILTROS[filtro].params, page: pageParam, per_page: 15 }),
    getNextPageParam: (ultima) => (ultima.current_page < ultima.last_page ? ultima.current_page + 1 : undefined),
  });

  const datos = consulta.data?.pages.flatMap((p) => p.data) ?? [];
  const total = consulta.data?.pages[0]?.total ?? 0;
  const abrir = (id: number) =>
    router.push({ pathname: cuenta.rol === 'cliente' ? '/cliente/viaje/[id]' : '/conductor/viaje/[id]', params: { id: String(id) } });

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.surface }}>
      <View style={{ padding: spacing.margin, gap: spacing.md }}>
        <Texto variante="headlineMdMobile" color={colors.primary} accessibilityRole="header">
          {cuenta.rol === 'cliente' ? 'Mis viajes' : 'Historial de viajes'}
        </Texto>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.sm }}>
          {filtros.map((f) => (
            <Chip key={f} texto={FILTROS[f].texto} seleccionado={filtro === f} onPress={() => setFiltro(f)} />
          ))}
        </ScrollView>
      </View>
      <BannerConexion />
      {consulta.isLoading ? (
        <Cargando />
      ) : consulta.error && !datos.length ? (
        <VistaError error={consulta.error} alReintentar={() => consulta.refetch()} />
      ) : (
        <FlatList
          data={datos}
          keyExtractor={(v) => String(v.id)}
          contentContainerStyle={{ padding: spacing.margin, paddingTop: 0, gap: spacing.md, flexGrow: 1 }}
          renderItem={({ item }) => <FilaViaje viaje={item} onPress={() => abrir(item.id)} />}
          refreshControl={<RefreshControl refreshing={consulta.isRefetching && !consulta.isFetchingNextPage} onRefresh={() => consulta.refetch()} tintColor={colors.primary} />}
          onEndReachedThreshold={0.4}
          onEndReached={() => {
            if (consulta.hasNextPage && !consulta.isFetchingNextPage) void consulta.fetchNextPage();
          }}
          ListHeaderComponent={
            datos.length ? (
              <Texto variante="labelSm" color={colors.onSurfaceVariant}>
                {total} {total === 1 ? 'viaje' : 'viajes'}
              </Texto>
            ) : null
          }
          ListFooterComponent={consulta.isFetchingNextPage ? <ActivityIndicator color={colors.primaryContainer} /> : null}
          ListEmptyComponent={
            <VistaVacia
              icono="directions-car"
              titulo={filtro === 'todos' ? 'Todavía no hay viajes' : 'No hay viajes con este filtro'}
              texto={cuenta.rol === 'cliente' && filtro === 'todos' ? 'Cuando pidas tu primer viaje, lo vas a ver acá.' : undefined}
              accion={
                filtro !== 'todos' ? (
                  <Boton titulo="Ver todos" variante="secundario" onPress={() => setFiltro('todos')} />
                ) : cuenta.rol === 'cliente' ? (
                  <Boton titulo="Pedir un viaje" onPress={() => router.navigate('/cliente')} />
                ) : undefined
              }
            />
          }
        />
      )}
    </SafeAreaView>
  );
}
