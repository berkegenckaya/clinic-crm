# Cloudflare in front: proxied records (CDN, WAF, DDoS) to the app host's
# Elastic IP, and an Origin CA certificate for Full (strict) TLS between
# Cloudflare and kamal-proxy.

resource "cloudflare_dns_record" "host" {
  for_each = toset([var.app_host, var.admin_host])
  zone_id  = var.cloudflare_zone_id
  name     = each.value
  type     = "A"
  content  = aws_eip.app.public_ip
  proxied  = true
  ttl      = 1
}

resource "tls_private_key" "origin" {
  algorithm   = "ECDSA"
  ecdsa_curve = "P256"
}

resource "tls_cert_request" "origin" {
  private_key_pem = tls_private_key.origin.private_key_pem
  subject { common_name = var.app_host }
  dns_names = [var.app_host, var.admin_host]
}

resource "cloudflare_origin_ca_certificate" "origin" {
  csr                = tls_cert_request.origin.cert_request_pem
  hostnames          = [var.app_host, var.admin_host]
  request_type       = "origin-ecc"
  requested_validity = 5475 # 15 years; trusted only by Cloudflare
}
