FROM nginx:alpine

# Remove default config
RUN rm /etc/nginx/conf.d/default.conf

# Copy custom config
COPY nginx.conf /etc/nginx/nginx.conf

# Create directories for CRL and certs
RUN mkdir -p /var/www/html/crl /var/www/html/certs

EXPOSE 8888 8899 8887

CMD ["nginx", "-g", "daemon off;"]
