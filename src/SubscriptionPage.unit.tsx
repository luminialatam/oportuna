import assert from 'node:assert/strict';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { SubscriptionPage } from './SubscriptionPage';

const markup = renderToString(
  React.createElement(SubscriptionPage, { csrfToken: '', canRequest: false })
);

assert.match(markup, /Plan y suscripción/);
assert.match(markup, /Cargando plan/);
console.log('SubscriptionPage renders its loading state before the plan request resolves.');
