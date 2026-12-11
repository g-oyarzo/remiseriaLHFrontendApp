import { matrizQR, tramos } from '@/components/CodigoQR';

describe('código QR', () => {
  it('genera una matriz cuadrada con los patrones de posición', () => {
    const matriz = matrizQR('https://www.mercadopago.com.ar/checkout/v1/redirect?pref_id=123-abc');
    expect(matriz).not.toBeNull();
    const n = matriz!.length;
    expect(n).toBeGreaterThanOrEqual(21);
    expect((n - 17) % 4).toBe(0);
    expect(matriz!.every((fila) => fila.length === n)).toBe(true);
    // Esquinas de los tres buscadores (7x7) siempre oscuras.
    expect(matriz![0][0] && matriz![0][n - 1] && matriz![n - 1][0]).toBe(true);
  });

  it('textos distintos dan códigos distintos', () => {
    expect(matrizQR('https://a.example/1')).not.toEqual(matrizQR('https://a.example/2'));
  });

  it('devuelve null si el texto no entra en un QR', () => {
    expect(matrizQR('x'.repeat(5000))).toBeNull();
  });

  it('agrupa módulos contiguos por color', () => {
    expect(tramos([true, true, false, true, false, false, false])).toEqual([
      [true, 2],
      [false, 1],
      [true, 1],
      [false, 3],
    ]);
    expect(tramos([])).toEqual([]);
  });
});
