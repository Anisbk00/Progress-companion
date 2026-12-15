export function weightKg(value: number, unit: string) {
  return unit === 'lb' || unit === 'lbs' ? value * 0.45359237 : value;
}

export function displayWeight(kg: number, unit: string) {
  return String(Number((kg / weightKg(1, unit)).toFixed(2)));
}

export function profileDate(value?: Date | string | null) {
  if (!value) return '';
  return (value instanceof Date ? value.toISOString() : value).slice(0, 10);
}

export function profileFields(fields: {
  heightCm: number | null;
  biologicalSex: string | null;
  birthDate: string | Date | null;
  targetWeightKg: number | null;
  currentWeight: number | null;
  weightUnit: string;
}) {
  return {
    heightCm: fields.heightCm ?? undefined,
    biologicalSex: fields.biologicalSex || undefined,
    birthDate: profileDate(fields.birthDate) || undefined,
    targetWeightKg: fields.targetWeightKg ?? undefined,
    ...(fields.currentWeight == null ? {} : {
      currentWeight: Number(weightKg(fields.currentWeight, fields.weightUnit).toFixed(4)),
      weightUnit: 'kg',
    }),
  };
}
