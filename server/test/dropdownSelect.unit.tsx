import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { DropdownSelect } from '../../src/DropdownSelect';

const markup = renderToStaticMarkup(
  <label>
    Región
    <DropdownSelect value="rm" aria-label="Región" onChange={() => undefined}>
      <option value="">Todas</option>
      <option value="rm">Región Metropolitana</option>
      <option value="valpo" disabled>Valparaíso</option>
    </DropdownSelect>
  </label>,
);

assert.match(markup, /role="combobox"/);
assert.match(markup, /aria-haspopup="listbox"/);
assert.match(markup, /aria-expanded="false"/);
assert.match(markup, /aria-label="Región"/);
assert.match(markup, /Región Metropolitana/);
assert.match(markup, /leasy-dropdown-trigger/);

const uncontrolled = renderToStaticMarkup(<DropdownSelect defaultValue="daily"><option value="hourly">Cada hora</option><option value="daily">Diaria</option></DropdownSelect>);
assert.match(uncontrolled, /Diaria/);

console.log('DropdownSelect presenta el valor, la etiqueta accesible y el estado cerrado.');
