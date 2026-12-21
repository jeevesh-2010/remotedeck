"""Self-signed TLS certificate helper for HTTPS gyro air-mouse support on LAN."""

from __future__ import annotations

import datetime
import ipaddress
import logging
from pathlib import Path

from .config import get_config_dir

logger = logging.getLogger(__name__)


def ensure_tls_cert(local_ip: str) -> tuple[Path, Path] | None:
    """Create or reuse a local self-signed TLS cert covering localhost and the LAN IP.

    Returns ``(cert_path, key_path)`` or ``None`` if ``cryptography`` is unavailable.
    """
    try:
        from cryptography import x509
        from cryptography.hazmat.primitives import hashes, serialization
        from cryptography.hazmat.primitives.asymmetric import rsa
        from cryptography.x509.oid import NameOID
    except ImportError:
        logger.warning("cryptography package not installed; HTTPS gyro mode disabled.")
        return None

    tls_dir = get_config_dir() / "tls"
    tls_dir.mkdir(parents=True, exist_ok=True)
    cert_path = tls_dir / "cert.pem"
    key_path = tls_dir / "key.pem"
    ip_marker = tls_dir / "cert_ip.txt"

    # Reuse existing cert if valid for current LAN IP and not near expiry
    if cert_path.is_file() and key_path.is_file() and ip_marker.is_file():
        try:
            saved_ip = ip_marker.read_text(encoding="utf-8").strip()
            existing = x509.load_pem_x509_certificate(cert_path.read_bytes())
            now = datetime.datetime.now(datetime.timezone.utc)
            not_after = existing.not_valid_after_utc
            if saved_ip == local_ip and (not_after - now).days > 14:
                return cert_path, key_path
        except Exception:
            pass

    try:
        key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
        subject = issuer = x509.Name(
            [
                x509.NameAttribute(NameOID.COMMON_NAME, "RemoteDeck Local"),
                x509.NameAttribute(NameOID.ORGANIZATION_NAME, "RemoteDeck"),
            ]
        )

        san_entries: list[x509.GeneralName] = [
            x509.DNSName("localhost"),
            x509.IPAddress(ipaddress.IPv4Address("127.0.0.1")),
        ]
        try:
            lan_addr = ipaddress.ip_address(local_ip)
            if lan_addr not in (ipaddress.IPv4Address("127.0.0.1"),):
                san_entries.append(x509.IPAddress(lan_addr))
        except ValueError:
            pass

        now = datetime.datetime.now(datetime.timezone.utc)
        cert = (
            x509.CertificateBuilder()
            .subject_name(subject)
            .issuer_name(issuer)
            .public_key(key.public_key())
            .serial_number(x509.random_serial_number())
            .not_valid_before(now - datetime.timedelta(minutes=5))
            .not_valid_after(now + datetime.timedelta(days=365))
            .add_extension(x509.SubjectAlternativeName(san_entries), critical=False)
            .add_extension(x509.BasicConstraints(ca=False, path_length=None), critical=True)
            .sign(key, hashes.SHA256())
        )

        key_path.write_bytes(
            key.private_bytes(
                encoding=serialization.Encoding.PEM,
                format=serialization.PrivateFormat.TraditionalOpenSSL,
                encryption_algorithm=serialization.NoEncryption(),
            )
        )
        cert_path.write_bytes(cert.public_bytes(serialization.Encoding.PEM))
        ip_marker.write_text(local_ip, encoding="utf-8")
        logger.info("Generated self-signed TLS certificate for %s at %s", local_ip, cert_path)
        return cert_path, key_path
    except Exception as exc:
        logger.warning("Failed to generate TLS certificate: %s", exc)
        return None
