'use strict';
// RV-1.4: /api/consent-texts/:code. Teks yang ditampilkan ke karyawan, untuk semua pengguna yang login; memasangnya lewat /api/platform.
const express = require('express');
const { notFound } = require('../errors');

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

function consentTextRoutes({ consentTexts }) {
  const r = express.Router();
  r.get('/:code', wrap(async (req, res) => {
    const text = await consentTexts.get(req.params.code);
    if (!text) throw notFound('Teks persetujuan tidak ditemukan');
    res.json({ data: text });
  }));
  return r;
}

module.exports = { consentTextRoutes };
