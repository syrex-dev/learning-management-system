# syntax=docker/dockerfile:1

FROM node:22-alpine AS assets
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY vite.config.js tsconfig.json ./
COPY resources ./resources
RUN npm run build

FROM composer:2 AS vendor
WORKDIR /app
COPY composer.json composer.lock ./
RUN composer install --no-dev --no-interaction --prefer-dist --optimize-autoloader --no-scripts

FROM php:8.5-fpm-alpine AS app
WORKDIR /var/www/html

RUN apk add --no-cache \
    bash \
    curl \
    icu-dev \
    libzip-dev \
    postgresql-client \
    postgresql-dev \
    sqlite-dev \
    oniguruma-dev \
    && docker-php-ext-install -j$(nproc) \
        pdo \
        pdo_pgsql \
        pdo_sqlite \
        zip \
        intl \
        mbstring \
        bcmath

COPY docker/php/local.ini /usr/local/etc/php/conf.d/99-lms.ini
COPY docker/entrypoint.sh /usr/local/bin/lms-entrypoint.sh
RUN sed -i 's/\r$//' /usr/local/bin/lms-entrypoint.sh \
    && chmod +x /usr/local/bin/lms-entrypoint.sh

COPY . .
COPY --from=vendor /app/vendor ./vendor
COPY --from=assets /app/public/build ./public/build

RUN cp -r public /opt/lms-public \
    && mkdir -p storage/framework/cache storage/framework/sessions storage/framework/views storage/logs bootstrap/cache \
    && chown -R www-data:www-data public /opt/lms-public storage bootstrap/cache

USER www-data

EXPOSE 9000
ENTRYPOINT ["/usr/local/bin/lms-entrypoint.sh"]
CMD ["php-fpm"]
