'use strict';

const crypto = require('node:crypto');
const { defaultStore: supabase } = require('../db/supabase-store');
const ai = require('../ai');

async function submitBug(user, input = {}) {
  const title = String(input.title || '').trim().slice(0, 140);
  const description = String(input.description || input.message || '').trim().slice(0, 4000);
  if (!title || !description) {
    throw Object.assign(new Error('Bug title and description are required.'), { status: 400 });
  }
  const report = {
    id: crypto.randomUUID(),
    title,
    description,
    page: String(input.page || '/dashboard.html').slice(0, 200),
    createdAt: new Date().toISOString(),
  };
  if (supabase.configured()) await supabase.addBugReport(user || null, report);
  return report;
}

async function askSupport({ message, provider } = {}) {
  return ai.chat({ message, provider });
}

function isAiConfigured() {
  return ai.settings().configured;
}

module.exports = { submitBug, askSupport, isAiConfigured };
