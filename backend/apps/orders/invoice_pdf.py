from decimal import Decimal
from django.utils import timezone


def _pdf_escape(text: str) -> str:
    cleaned = str(text or "").encode("latin-1", "replace").decode("latin-1")
    return cleaned.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")


def _fmt_currency(amount) -> str:
    value = Decimal(str(amount or "0.00")).quantize(Decimal("0.01"))
    return f"INR {value:,.2f}"


def generate_order_invoice_pdf(order) -> bytes:
    """
    Generate an authoritative A4 PDF invoice for an Order without external dependencies.
    Only includes charges actually recorded on the Order (never invents tax or GST IDs).
    """
    commands = []

    def add_text(x: int, y: int, text: str, *, size: int = 10, bold: bool = False):
        font = "/F2" if bold else "/F1"
        commands.append(
            f"BT {font} {size} Tf 1 0 0 1 {x} {y} Tm ({_pdf_escape(text)}) Tj ET"
        )

    def add_line(x1: int, y1: int, x2: int, y2: int):
        commands.append(f"{x1} {y1} m {x2} {y2} l S")

    # Header
    add_text(45, 790, "SNEAKS", size=20, bold=True)
    add_text(45, 772, "TAX / ORDER INVOICE", size=10, bold=True)

    placed_dt = order.placed_at or order.created_at
    if placed_dt:
        placed_str = timezone.localtime(placed_dt).strftime("%d %b %Y, %I:%M %p")
    else:
        placed_str = "-"

    add_text(340, 790, f"Invoice / Order #: {order.order_number}", size=9, bold=True)
    add_text(340, 775, f"Order Date: {placed_str}", size=9)
    add_text(340, 760, f"Order Status: {order.get_order_status_display()}", size=9)
    add_text(
        340,
        745,
        f"Payment: {order.get_payment_method_display()} ({order.get_payment_status_display()})",
        size=9,
    )

    add_line(45, 732, 550, 732)

    # Customer & Shipping Details
    add_text(45, 712, "Billed / Shipped To:", size=10, bold=True)
    y = 696
    address_lines = [
        order.shipping_full_name,
        f"Phone: {order.shipping_phone}",
        order.shipping_address_line_1,
        order.shipping_address_line_2,
        f"Landmark: {order.shipping_landmark}" if order.shipping_landmark else "",
        f"{order.shipping_city}, {order.shipping_state} - {order.shipping_postal_code}",
        order.shipping_country,
    ]
    for line in address_lines:
        if line and line.strip():
            add_text(45, y, line.strip()[:90], size=9)
            y -= 14

    y -= 10
    add_line(45, y, 550, y)
    y -= 18

    # Items Table Header
    add_text(45, y, "Item", size=9, bold=True)
    add_text(285, y, "Variant", size=9, bold=True)
    add_text(385, y, "Qty", size=9, bold=True)
    add_text(425, y, "Unit Price", size=9, bold=True)
    add_text(495, y, "Total", size=9, bold=True)
    y -= 8
    add_line(45, y, 550, y)
    y -= 16

    for item in order.items.all():
        if y < 130:
            break
        name = (item.product_name or "")[:40]
        variant = f"{item.color or '-'} / {item.size or '-'}"[:18]
        add_text(45, y, name, size=9)
        add_text(285, y, variant, size=9)
        add_text(385, y, str(item.quantity), size=9)
        add_text(425, y, _fmt_currency(item.unit_price), size=9)
        add_text(495, y, _fmt_currency(item.line_total), size=9)
        y -= 18

    y -= 6
    add_line(45, y, 550, y)
    y -= 20

    # Summary Totals
    def add_total_row(label: str, value: str, *, bold: bool = False):
        nonlocal y
        add_text(340, y, label, size=9 if not bold else 10, bold=bold)
        add_text(475, y, value, size=9 if not bold else 10, bold=bold)
        y -= 16

    add_total_row("Subtotal:", _fmt_currency(order.subtotal))

    if Decimal(str(order.discount_amount or "0.00")) > Decimal("0.00"):
        add_total_row("Discount:", f"-{_fmt_currency(order.discount_amount)}")

    shipping = Decimal(str(order.shipping_fee or "0.00"))
    add_total_row(
        "Shipping Fee (non-refundable):" if shipping > Decimal("0.00") else "Shipping Fee:",
        _fmt_currency(shipping) if shipping > Decimal("0.00") else "FREE",
    )

    tax = Decimal(str(order.tax_amount or "0.00"))
    if tax > Decimal("0.00"):
        add_total_row("Tax:", _fmt_currency(tax))

    add_line(340, y + 6, 550, y + 6)
    add_total_row("Grand Total:", _fmt_currency(order.total_amount), bold=True)

    wallet_used = Decimal(str(order.wallet_amount_used or "0.00"))
    if wallet_used > Decimal("0.00"):
        add_total_row("Wallet Applied:", f"-{_fmt_currency(wallet_used)}")
        add_total_row("Net Payable:", _fmt_currency(order.payable_amount), bold=True)

    add_text(
        45,
        55,
        "Thank you for shopping with SNEAKS. Shipping fees are non-refundable once delivered.",
        size=8,
    )

    stream_bytes = "\n".join(commands).encode("latin-1")

    objects = [
        b"1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
        b"2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n",
        b"3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>\nendobj\n",
        b"4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n",
        b"5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n",
        (
            f"6 0 obj\n<< /Length {len(stream_bytes)} >>\nstream\n".encode("latin-1")
            + stream_bytes
            + b"\nendstream\nendobj\n"
        ),
    ]

    pdf = bytearray(b"%PDF-1.4\n")
    offsets = [0]
    for obj in objects:
        offsets.append(len(pdf))
        pdf.extend(obj)

    xref_pos = len(pdf)
    pdf.extend(f"xref\n0 {len(offsets)}\n".encode("latin-1"))
    pdf.extend(b"0000000000 65535 f \n")
    for offset in offsets[1:]:
        pdf.extend(f"{offset:010d} 00000 n \n".encode("latin-1"))

    pdf.extend(
        (
            f"trailer\n<< /Size {len(offsets)} /Root 1 0 R >>\n"
            f"startxref\n{xref_pos}\n%%EOF\n"
        ).encode("latin-1")
    )
    return bytes(pdf)
