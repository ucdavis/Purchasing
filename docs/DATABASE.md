# PrePurchasing database project

[`PurchasingTP.AzureDb`](../PurchasingTP.AzureDb/PurchasingTP.AzureDb.sqlproj)
defines the application schema in SQL. Use the .NET SDK selected by
[`global.json`](../global.json) to build it from the repository root.

```sh
dotnet build PurchasingTP.AzureDb/PurchasingTP.AzureDb.sqlproj -c Release
```

This creates `PurchasingTP.AzureDb/bin/Release/PurchasingTP.AzureDb.dacpac`
for Azure SQL Database V12. The build runs locally without a database connection.
The application release pipeline does not deploy this package.

For a fresh local SQL Server 2022 database, build the same project with
the local target selected.

```sh
dotnet build PurchasingTP.AzureDb/PurchasingTP.AzureDb.sqlproj -c Release -p:SqlServer2022=true
```

The local package goes to
`PurchasingTP.AzureDb/bin/Release/SqlServer2022/PurchasingTP.AzureDb.dacpac`.
It omits the Azure Data Sync schema and types and the Azure refactor log.
Neither package includes sample data.

## Compare a database with Git

1. Build the package that matches the database. For TEST and production,
   use the default Azure SQL build.
2. In VS Code, use the [MSSQL extension's Schema Compare](https://learn.microsoft.com/en-us/sql/tools/visual-studio-code-extensions/mssql/mssql-schema-compare).
   Connect with a read-only account that can view the schema definitions.
   Keep credentials and saved connections outside the repository.
3. In Object Explorer, right-click the database and choose **Schema Compare**.
   Confirm the **Source** is the intended database. Set **Target** to the
   freshly built `.dacpac`. Start a new comparison each time. The historical
   `.scmp` files in the project point to old development environments.
4. Select **Compare** and inspect the differences. Stop before applying any
   changes. In this direction, an addition means the database has an object
   missing from the package. A deletion can mean the change in Git is still
   awaiting deployment. Review environment-specific objects such as
   maintenance procedures separately.
5. For each confirmed application change, edit the corresponding source SQL
   in a branch, rebuild and compare again. Review the SQL diff in the PR.
   Coordinate any database deployment separately.

For example, if a column was widened in TEST, update its `CREATE TABLE`
definition under [`dbo/Tables`](../PurchasingTP.AzureDb/dbo/Tables), then
verify the difference disappears after rebuilding. Check the application's
mapping and validation for the new length.

The SDK automatically includes new `.sql` files under the project directory.
Use the active `_1.sql` files where duplicates exist. The project explicitly
excludes the older copies and `udf_GetOrderInformationForUnex.sql`, which
can still appear in a database comparison. Keep ad hoc scripts outside the
project directory.
