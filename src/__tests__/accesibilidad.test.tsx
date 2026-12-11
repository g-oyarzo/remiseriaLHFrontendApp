import { render, screen } from '@testing-library/react-native';

import { Boton, Icono } from '@/components/ui';

/** MOB-010: los íconos son decorativos y no ensucian el nombre accesible. */
describe('accesibilidad', () => {
  it('el ícono queda oculto para TalkBack', async () => {
    await render(<Icono nombre="close" />);
    const nodo = screen.toJSON() as { props: Record<string, unknown> } | null;
    expect(nodo?.props).toMatchObject({
      accessible: false,
      importantForAccessibility: 'no',
      accessibilityElementsHidden: true,
    });
  });

  it('un botón con ícono se anuncia solo con su texto', async () => {
    await render(<Boton titulo="Guardar" icono="check" onPress={() => {}} />);
    expect(screen.getByRole('button', { name: 'Guardar' })).toBeOnTheScreen();
  });
});
