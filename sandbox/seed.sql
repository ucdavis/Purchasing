IF SUSER_ID('SandboxApp') IS NULL
    CREATE LOGIN SandboxApp WITH PASSWORD = 'OnlyLocalSandbox123!';
IF USER_ID('SandboxApp') IS NULL
    CREATE USER SandboxApp FOR LOGIN SandboxApp;
GRANT SELECT, INSERT, UPDATE, DELETE, EXECUTE, REFERENCES ON SCHEMA::dbo TO SandboxApp;
GO

-- This post-deploy script runs on every start. Preserve all edits until a volume reset.
SET XACT_ABORT ON;
BEGIN TRANSACTION;
IF NOT EXISTS (SELECT 1 FROM dbo.Users WHERE Id = 'requester')
BEGIN
    INSERT dbo.Roles (Id, Name, Level) VALUES
        ('RV', 'Reviewer', 0), ('RQ', 'Requester', 1), ('AP', 'Approver', 2),
        ('AM', 'Account Manager', 3), ('PR', 'Purchaser', 4);

    INSERT dbo.OrderStatusCodes (Id, Name, Level, IsComplete) VALUES
        ('RQ', 'Requester', 1, 0), ('AP', 'Approver', 2, 0), ('CA', 'Conditional Approver', 2, 0),
        ('AM', 'Account Manager', 3, 0), ('PR', 'Purchaser', 4, 0),
        ('CP', 'Complete', 5, 1), ('OD', 'Denied', 6, 1), ('OC', 'Cancelled', 7, 1),
        ('CN', 'Complete without upload', 8, 1);

    INSERT dbo.OrderTypes (Id, Name, PurchaserAssignable) VALUES
        ('OR', 'Order Request', 0), ('PC', 'Purchasing Card', 1);
    INSERT dbo.ShippingTypes (Id, Name) VALUES
        ('ST', 'Standard'), ('ON', 'Overnight'), ('EX', 'Expedited'),
        ('WC', 'Will call'), ('VD', 'Vendor will deliver'), ('NS', 'No shipping required');
    INSERT dbo.UnitOfMeasures (Id, Name) VALUES ('EA', 'Each'), ('BX', 'Box'), ('PK', 'Pack');
    INSERT dbo.vCommodities (Id, Name, IsActive) VALUES
        ('TEST1001', 'Office supplies', 1), ('TEST1002', 'Lab supplies', 1);

    INSERT dbo.Users (Id, FirstName, LastName, Email) VALUES
        ('requester', 'Riley', 'Requester', 'requester@example.test'),
        ('approver', 'Alex', 'Approver', 'approver@example.test'),
        ('manager', 'Morgan', 'Manager', 'manager@example.test'),
        ('purchaser', 'Parker', 'Purchaser', 'purchaser@example.test');

    INSERT dbo.vOrganizations (Id, Name, TypeCode, TypeName, IsActive)
        VALUES ('X-DEMO', 'Sandbox Studies', 'D', 'Department', 1);
    INSERT dbo.Workgroups (Name, PrimaryOrganizationId, RequireApproval)
        VALUES ('Sandbox Lab', 'X-DEMO', 1);
    INSERT dbo.WorkgroupsXOrganizations (WorkgroupId, OrganizationId) VALUES (1, 'X-DEMO');
    INSERT dbo.WorkgroupPermissions (WorkgroupId, UserId, RoleId) VALUES
        (1, 'requester', 'RQ'), (1, 'approver', 'AP'), (1, 'manager', 'AM'), (1, 'purchaser', 'PR');

    INSERT dbo.States (Id, Name) VALUES ('CA', 'California');
    INSERT dbo.WorkgroupAddresses (WorkgroupId, Name, Building, Room, Address, City, StateId, Zip)
        VALUES (1, 'Lab receiving', 'Sample Hall', '101', '1 Example Way', 'Sandbox', 'CA', '00000');
    INSERT dbo.WorkgroupVendors (WorkgroupId, Name, Line1, City, State, Zip, CountryCode, Email)
        VALUES (1, 'Example Supplies', '2 Sample Road', 'Sandbox', 'CA', '00000', 'US', 'orders@example.test');

    INSERT dbo.Orders (RequestNumber, OrderTypeId, WorkgroupVendorId, WorkgroupAddressId, ShippingTypeId,
        WorkgroupId, OrganizationId, CreatedBy, DeliverTo, DateCreated, DateNeeded, AllowBackorder, EstimatedTax,
        Justification, BusinessPurpose, LineItemSummary, Total, OrderStatusCodeId, ConsumerTrackingId)
    VALUES
        ('DEMO-1001', 'OR', 1, 1, 'ST', 1, 'X-DEMO', 'requester', 'Riley Requester',
         '20261212', '20261219', 0, 0, 'Record observations in the field.', 'Field study',
         'Waterproof notebooks', 36, 'AP', '00000000-0000-0000-0000-000000001001'),
        ('DEMO-1002', 'PC', 1, 1, 'ST', 1, 'X-DEMO', 'requester', 'Riley Requester',
         '20261205', '20261210', 0, 0, 'Organize sample trays.', 'Lab inventory',
         'Index cards', 12, 'CP', '00000000-0000-0000-0000-000000001002');

    INSERT dbo.LineItems (OrderId, Description, Quantity, Unit, UnitPrice, QuantityReceived, QuantityPaid)
        VALUES (1, 'Waterproof notebooks', 3, 'EA', 12, 0, 0), (2, 'Index cards', 2, 'PK', 6, 2, 2);
    INSERT dbo.Splits (OrderId, Amount) VALUES (1, 36), (2, 12);
    INSERT dbo.Approvals (OrderId, SplitId, UserId, OrderStatusCodeId, Completed) VALUES
        (1, 1, 'approver', 'AP', 0), (1, 1, 'manager', 'AM', 0), (1, 1, 'purchaser', 'PR', 0),
        (2, 2, 'approver', 'AP', 1), (2, 2, 'manager', 'AM', 1), (2, 2, 'purchaser', 'PR', 1);
    INSERT dbo.OrderTracking (OrderId, UserId, OrderStatusCodeId, DateCreated, Description) VALUES
        (1, 'requester', 'RQ', '2026-12-12T09:00:00', 'Order created'),
        (2, 'requester', 'RQ', '2026-12-05T09:00:00', 'Order created'),
        (2, 'approver', 'AP', '2026-12-05T10:00:00', 'Order approved'),
        (2, 'manager', 'AM', '2026-12-05T11:00:00', 'Funding reviewed'),
        (2, 'purchaser', 'CP', '2026-12-06T09:00:00', 'Order completed');
    -- The tracking trigger uses the server clock. Restore the fixture dates.
    UPDATE dbo.Orders SET DateLastAction = (SELECT MAX(DateCreated) FROM dbo.OrderTracking WHERE OrderId = Orders.Id);
    INSERT dbo.OrderComments (OrderId, UserId, DateCreated, Text)
        VALUES (1, 'requester', '2026-12-12T09:05:00', 'Please deliver to the lab before the field trip.');
END;
COMMIT;
