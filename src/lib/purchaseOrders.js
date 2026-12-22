export function purchaseOrderStatus(status) {
  return status.toLowerCase().split('_').map(word => word[0].toUpperCase() + word.slice(1)).join(' ')
}

export function purchaseOrderSummary(order) {
  return {
    id: order.id, number: order.poNumber, supplierId: order.supplierId, warehouseId: order.warehouseId,
    supplier: order.supplier.companyName, warehouse: order.warehouse.name,
    items: order.items.length, amount: Number(order.total), subtotal: Number(order.subtotal),
    tax: Number(order.tax), shipping: Number(order.shipping),
    date: order.orderDate?.slice(0, 10) || '', expected: order.expectedDelivery?.slice(0, 10) || '',
    expectedDelivery: order.expectedDelivery, updatedAt: order.updatedAt, approvalDeadline: order.approvalDeadline,
    status: purchaseOrderStatus(order.status), createdBy: `${order.createdBy.firstName} ${order.createdBy.lastName}`,
    linkedProject: false, reference: order.reference || '', notes: order.notes || '',
    lines: order.items.map(item => ({
      id: item.id, productId: item.productId, quantity: item.quantity, received: item.receivedQuantity,
      cost: Number(item.unitCost), subtotal: Number(item.subtotal)
    }))
  }
}
