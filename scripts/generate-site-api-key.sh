#!/usr/bin/env bash
# Генерує SITE_AGENT_API_KEY для .env
KEY="$(openssl rand -hex 24)"
echo "SITE_AGENT_API_KEY=\"$KEY\""
echo ""
echo "Додайте рядок у .env і на продакшені. Документація: /docs/api"