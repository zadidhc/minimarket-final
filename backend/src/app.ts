import { RoleAccessService } from './modules/roles/application/RoleAccessService.js';
import { PrismaRoleAccess } from './modules/roles/infrastructure/PrismaRoleAccess.js';
import { createRoleAccessRouter, roleAccessErrorHandler } from './modules/roles/infrastructure/roleAccessRoutes.js';
import { InventoryControlService } from './modules/inventory/application/InventoryControlService.js';
import { PrismaInventoryControl } from './modules/inventory/infrastructure/PrismaInventoryControl.js';
import { createInventoryControlRouter, inventoryControlErrorHandler } from './modules/inventory/infrastructure/inventoryRoutes.js';
import { createTransferRouter, transferErrorHandler } from './modules/transfers/infrastructure/transferRoutes.js';
import { PrismaTransfers } from './modules/transfers/infrastructure/PrismaTransfers.js';
import { TransferService } from './modules/transfers/application/TransferService.js';
import { CustomerService } from './modules/customers/application/CustomerService.js';
import { PrismaCustomerRepository } from './modules/customers/infrastructure/PrismaCustomerRepository.js';
import { createCustomerRouter, customerErrorHandler } from './modules/customers/infrastructure/customerRoutes.js';
import { createOrganizationRouter, organizationErrorHandler } from './modules/organization/infrastructure/organizationRoutes.js';
import { PrismaOrganizationRepository } from './modules/organization/infrastructure/PrismaOrganizationRepository.js';
import { createManagementRouter } from './modules/organization/infrastructure/managementRoutes.js';
import { PrismaManagementReadRepository } from './modules/organization/infrastructure/PrismaManagementReadRepository.js';
import { getPrismaClient } from './shared/infrastructure/prisma/prismaClient.js';
import express, { type Express } from 'express';
import { usesPrisma } from './config/persistenceMode.js';
import { authService } from './config/authContainer.js';
import { catalogRepository } from './config/catalogContainer.js';
import type { AuthService } from './modules/auth/application/use-cases/AuthService.js';
import { authErrorHandler, createAuthRouter, requireAuth } from './modules/auth/infrastructure/http/authRoutes.js';
import type { CatalogRepository } from './modules/catalog/application/ports/CatalogRepository.js';
import { catalogErrorHandler, createCatalogRouter } from './modules/catalog/infrastructure/http/catalogRoutes.js';
import { HttpError, errorHandler, notFoundHandler } from './shared/http/error-handler.js';
import { stockReceiptService } from './config/procurementContainer.js';
import { supplierService } from './config/supplierContainer.js';
import { createSupplierRouter, supplierErrorHandler } from './modules/procurement/infrastructure/http/supplierRoutes.js';
import type { StockReceiptService } from './modules/procurement/application/use-cases/StockReceiptService.js';
import { createStockReceiptRouter, stockReceiptErrorHandler } from './modules/procurement/infrastructure/http/stockReceiptRoutes.js';
import { userAccountService } from './config/usersContainer.js';
import type { UserAccountService } from './modules/users/application/use-cases/UserAccountService.js';
import { createUserAccountRouter, userAccountErrorHandler } from './modules/users/infrastructure/http/userAccountRoutes.js';
import { createSaleRouter, salesErrorHandler } from './modules/sales/infrastructure/http/saleRoutes.js';
import { SaleService } from './modules/sales/application/use-cases/SaleService.js';
import { CashierReadService } from './modules/sales/application/use-cases/CashierReadService.js';
import { PrismaCashierReadRepository } from './modules/sales/infrastructure/persistence/PrismaCashierReadRepository.js';
import { PrismaSaleRepository } from './modules/sales/infrastructure/persistence/PrismaSaleRepository.js';
import { PrismaTransactionManager } from './shared/infrastructure/prisma/PrismaTransactionManager.js';

import { createCashShiftRouter, cashShiftErrorHandler } from './modules/cash/infrastructure/cashShiftRoutes.js';
import { PrismaCashShiftService } from './modules/cash/infrastructure/PrismaCashShiftService.js';

import { CashRegisterService } from './modules/cash/application/CashRegisterService.js';
import { PrismaCashRegisters } from './modules/cash/infrastructure/PrismaCashRegisters.js';
import { createCashRegisterRouter, cashRegisterErrorHandler } from './modules/cash/infrastructure/cashRegisterRoutes.js';
import { createReportRouter, reportErrorHandler } from './modules/reports/infrastructure/reportRoutes.js';
import { PrismaReports } from './modules/reports/infrastructure/PrismaReports.js';
import { Reports } from './modules/reports/application/Reports.js';

export function createApp(repo?: CatalogRepository, auth?: AuthService, receipts?: StockReceiptService, users?: UserAccountService): Express {
  const app = express();
  app.disable('x-powered-by');
  app.use('/api/admin/users', express.json({ limit: '1mb', strict: false }));
  app.use(express.json({ limit: '1mb' }));

  app.get(['/health', '/api/health'], (_req, res) => {
    res.json({ status: 'ok', service: 'minimarket-backend' });
  });

  const authSvc = auth ?? authService();
  // /api/auth/login es público; el resto de /api exige un token válido.
  app.use('/api/auth', createAuthRouter(authSvc));
  app.use('/api', requireAuth(authSvc));
  app.use('/api', createCatalogRouter(repo ?? catalogRepository()));
  app.use('/api', createManagementRouter(() => {
    if (!usesPrisma()) throw new HttpError(503, 'Las consultas operativas requieren PostgreSQL.');
    return new PrismaManagementReadRepository(getPrismaClient());
  }, usesPrisma));
  app.use('/api', createReportRouter(() => new Reports(new PrismaReports(getPrismaClient())), usesPrisma));
  app.use('/api', createOrganizationRouter(() => {
    if (!usesPrisma()) throw new HttpError(503, 'La configuración requiere PostgreSQL.');
    return new PrismaOrganizationRepository(getPrismaClient());
  }, usesPrisma));
  // Recepción de mercadería (CU-04): listado, registro, detalle, confirmación y anulación.
  app.use('/api', createStockReceiptRouter(() => receipts ?? stockReceiptService()));
  app.use('/api', createSupplierRouter(supplierService));
  app.use('/api', createUserAccountRouter(() => users ?? userAccountService()));
  app.use('/api', createCashShiftRouter(() => {
    if (!usesPrisma()) throw new HttpError(503, 'Los turnos de caja requieren PostgreSQL.');
    return new PrismaCashShiftService(getPrismaClient());
  }));
  app.use('/api', createTransferRouter(() => {
    if (!usesPrisma()) throw new HttpError(503, 'Las transferencias requieren PostgreSQL.');
    return new TransferService(new PrismaTransfers(getPrismaClient()));
  }));
  app.use('/api', createCustomerRouter(() => {
    if (!usesPrisma()) throw new HttpError(503, 'El registro de clientes requiere PostgreSQL.');
    return new CustomerService(new PrismaCustomerRepository(getPrismaClient()));
  }));
  app.use('/api', createSaleRouter(() => {
    if (!usesPrisma()) throw new HttpError(503, 'Las ventas requieren PostgreSQL.');
    const prisma = getPrismaClient();
    return new SaleService(new PrismaSaleRepository(prisma), new PrismaTransactionManager(prisma));
  }, () => {
    if (!usesPrisma()) throw new HttpError(503, 'Las ventas requieren PostgreSQL.');
    return new CashierReadService(new PrismaCashierReadRepository(getPrismaClient()));
  }));
  app.use('/api', createCashRegisterRouter(() => {
    if (!usesPrisma()) throw new HttpError(503, 'La configuración requiere PostgreSQL.');
    return new CashRegisterService(new PrismaCashRegisters(getPrismaClient()));
  }));
  app.use('/api', createRoleAccessRouter(() => {
    if (!usesPrisma()) throw new HttpError(503, 'ROLE_ACCESS_REQUIRES_POSTGRES');
    return new RoleAccessService(new PrismaRoleAccess(getPrismaClient()));
  }));
  app.use('/api', createInventoryControlRouter(() => {
    if (!usesPrisma()) throw new HttpError(503, 'Los movimientos de inventario requieren PostgreSQL.');
    return new InventoryControlService(new PrismaInventoryControl(getPrismaClient()));
  }));
  app.use(authErrorHandler);
  app.use(reportErrorHandler);
  app.use(roleAccessErrorHandler);
  app.use(cashRegisterErrorHandler);
  app.use(inventoryControlErrorHandler);
  app.use(salesErrorHandler);
  app.use(cashShiftErrorHandler);
  app.use(transferErrorHandler);
  app.use(customerErrorHandler);
  app.use(userAccountErrorHandler);
  app.use(stockReceiptErrorHandler);
  app.use(supplierErrorHandler);
  app.use(catalogErrorHandler);
  app.use(organizationErrorHandler);
  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

export default createApp;
