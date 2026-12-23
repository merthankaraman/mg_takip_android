'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';

const unitPriceNumber = new Intl.NumberFormat('tr-TR', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 4,
});

const energyNumber = new Intl.NumberFormat('tr-TR', {
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

function EntryField({
  vin,
  sessionStart,
  value,
  action,
  inputName,
  inputLabel,
  saveLabel,
  editLabel,
  placeholder,
  fieldClassName,
  formatValue,
  formatInput,
}: {
  vin: string;
  sessionStart: number;
  value: number | null;
  action: (formData: FormData) => Promise<void>;
  inputName: string;
  inputLabel: string;
  saveLabel: string;
  editLabel: string;
  placeholder: string;
  fieldClassName: string;
  formatValue: (value: number) => string;
  formatInput: (value: number) => string;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [pending, startTransition] = useTransition();

  if (!editing) {
    return (
      <button
        type="button"
        className={`${fieldClassName} tv-cost-trigger${value === null ? ' is-empty' : ''}`}
        onClick={() => setEditing(true)}
        aria-label={value === null ? editLabel : `${editLabel} (düzenle)`}
      >
        {value === null ? 'Giriniz' : formatValue(value)}
      </button>
    );
  }

  return (
    <form
      className="tv-cost-form"
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        data.set('vin', vin);
        data.set('sessionStart', String(sessionStart));
        startTransition(async () => {
          await action(data);
          setEditing(false);
          router.refresh();
        });
      }}
    >
      <input
        name={inputName}
        type="text"
        inputMode="decimal"
        autoFocus
        defaultValue={value === null ? '' : formatInput(value)}
        placeholder={placeholder}
        aria-label={inputLabel}
        disabled={pending}
      />
      <button type="submit" disabled={pending} aria-label={saveLabel}>
        {pending ? <span className="spinner" /> : 'Kaydet'}
      </button>
      <button
        type="button"
        className="tv-cost-cancel"
        disabled={pending}
        onClick={() => setEditing(false)}
        aria-label="Vazgeç"
      >
        ×
      </button>
    </form>
  );
}

export function ChargeEnergyField({
  vin,
  sessionStart,
  energy,
  action,
}: {
  vin: string;
  sessionStart: number;
  energy: number | null;
  action: (formData: FormData) => Promise<void>;
}) {
  return (
    <EntryField
      vin={vin}
      sessionStart={sessionStart}
      value={energy}
      action={action}
      inputName="energy"
      inputLabel="Alınan enerji (kWh)"
      saveLabel="Enerjiyi kaydet"
      editLabel="Alınan enerjiyi gir"
      placeholder="0,00"
      fieldClassName="tv-energy-trigger"
      formatValue={(value) => `${energyNumber.format(value)} kWh`}
      formatInput={(value) => value.toFixed(2).replace('.', ',')}
    />
  );
}

export function ChargeUnitPriceField({
  vin,
  sessionStart,
  unitPrice,
  action,
}: {
  vin: string;
  sessionStart: number;
  unitPrice: number | null;
  action: (formData: FormData) => Promise<void>;
}) {
  return (
    <EntryField
      vin={vin}
      sessionStart={sessionStart}
      value={unitPrice}
      action={action}
      inputName="unitPrice"
      inputLabel="Elektrik birim fiyatı (₺/kWh)"
      saveLabel="Birim fiyatı kaydet"
      editLabel="Birim fiyatı gir"
      placeholder="0,00"
      fieldClassName="tv-unit-price-field"
      formatValue={(value) => `${unitPriceNumber.format(value)} ₺/kWh`}
      formatInput={(value) =>
        value.toFixed(4).replace(/0+$/, '').replace(/\.$/, '').replace('.', ',')
      }
    />
  );
}
