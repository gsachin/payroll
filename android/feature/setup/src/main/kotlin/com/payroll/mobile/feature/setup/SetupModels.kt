package com.payroll.mobile.feature.setup

import com.payroll.mobile.network.ApiException
import com.payroll.mobile.network.generated.FieldError

enum class SetupSection {
    PEOPLE,
    CLIENTS,
    PROJECTS,
    ROLES,
    PLACEMENTS,
}

enum class SetupFormKind(
    val section: SetupSection,
    val fields: List<String>,
) {
    PERSON(
        SetupSection.PEOPLE,
        listOf(
            "fullName",
            "role",
            "email",
            "mobile",
            "joinedOn",
            "bankAccountName",
            "bankAccountNumber",
            "bankIfsc",
            "idNumber",
            "address",
        ),
    ),
    CLIENT(
        SetupSection.CLIENTS,
        listOf(
            "name",
            "addressLine",
            "city",
            "state",
            "stateCode",
            "pinCode",
            "country",
            "gstin",
            "contactName",
            "contactMobile",
        ),
    ),
    PROJECT(
        SetupSection.PROJECTS,
        listOf(
            "kind",
            "clientId",
            "name",
            "status",
            "startDate",
            "endDate",
            "siteAddress",
            "siteCity",
            "siteState",
            "siteStateCode",
            "sitePinCode",
        ),
    ),
    JOB_ROLE(
        SetupSection.ROLES,
        listOf(
            "code",
            "name",
            "billRate",
            "costRate",
            "nightAllowance",
            "otherAllowance",
        ),
    ),
    PLACEMENT(
        SetupSection.PLACEMENTS,
        listOf(
            "employeeId",
            "projectId",
            "jobRoleId",
            "supervisorId",
            "startDate",
            "endDate",
            "billRate",
            "costRate",
            "nightAllowance",
            "otherAllowance",
            "weeklyOffDays",
        ),
    ),
}

data class SetupAccess(
    val role: String,
    val capabilities: Set<String>,
    val readOnly: Boolean,
    val canWrite: Boolean,
    val canViewPeople: Boolean,
    val canManagePeople: Boolean,
    val canArchiveDelete: Boolean,
) {
    companion object {
        private val ADMIN_ROLES = setOf("SUPER_ADMIN", "ADMIN")

        fun forRole(role: String, capabilities: Set<String>): SetupAccess {
            val isAdmin = role in ADMIN_ROLES
            val canManage = isAdmin && "admin.org" in capabilities
            return SetupAccess(
                role = role,
                capabilities = capabilities,
                readOnly = role == "VIEWER" || !canManage,
                canWrite = canManage && role != "VIEWER",
                canViewPeople = "people.view" in capabilities &&
                    role in setOf("SUPER_ADMIN", "ADMIN", "SUPERVISOR", "VIEWER"),
                canManagePeople = canManage && "people.view" in capabilities,
                canArchiveDelete = canManage && "accounts.archive_delete" in capabilities,
            )
        }
    }
}

data class SetupPerson(
    val id: String,
    val fullName: String,
    val role: String,
    val status: String,
    val version: Int,
    val email: String? = null,
    val mobile: String? = null,
    val joinedOn: String? = null,
    val exitedOn: String? = null,
    val bankLast4: String? = null,
    val idLast4: String? = null,
)

data class SetupClient(
    val id: String,
    val name: String,
    val addressLine: String,
    val city: String,
    val state: String,
    val stateCode: String,
    val pinCode: String,
    val country: String,
    val gstin: String? = null,
    val contactName: String? = null,
    val contactMobile: String? = null,
    val status: String? = null,
    val version: Int? = null,
)

data class SetupProject(
    val id: String,
    val kind: String,
    val clientId: String? = null,
    val name: String,
    val status: String,
    val startDate: String,
    val endDate: String? = null,
    val siteAddress: String? = null,
    val siteCity: String? = null,
    val siteState: String? = null,
    val siteStateCode: String? = null,
    val sitePinCode: String? = null,
    val version: Int? = null,
)

data class SetupJobRole(
    val id: String,
    val code: String,
    val name: String,
    val billRatePaise: Long,
    val costRatePaise: Long,
    val nightAllowancePaise: Long,
    val otherAllowancePaise: Long,
    val active: Boolean,
    val version: Int,
)

data class SetupPlacement(
    val id: String,
    val employeeId: String,
    val projectId: String,
    val jobRoleId: String,
    val startDate: String,
    val endDate: String? = null,
    val supervisorId: String? = null,
    val billRatePaise: Long? = null,
    val costRatePaise: Long? = null,
    val nightAllowancePaise: Long? = null,
    val otherAllowancePaise: Long? = null,
    val defaultNightShift: Boolean = false,
    val weeklyOffDays: List<Int> = emptyList(),
    val version: Int? = null,
)

data class PersonCreateInput(
    val fullName: String,
    val role: String,
    val joinedOn: String,
    val email: String? = null,
    val mobile: String? = null,
    val bankAccountName: String? = null,
    val bankAccountNumber: String? = null,
    val bankIfsc: String? = null,
    val idNumber: String? = null,
    val address: String? = null,
)

data class PersonUpdateInput(
    val fullName: String? = null,
    val role: String? = null,
    val email: String? = null,
    val mobile: String? = null,
    val version: Int,
)

data class ArchivePersonInput(
    val reason: String,
    val version: Int,
)

data class ClientInput(
    val name: String,
    val addressLine: String,
    val city: String,
    val state: String,
    val stateCode: String,
    val pinCode: String,
    val country: String,
    val gstin: String? = null,
    val contactName: String? = null,
    val contactMobile: String? = null,
    val version: Int? = null,
)

data class ProjectInput(
    val kind: String,
    val name: String,
    val status: String,
    val startDate: String,
    val clientId: String? = null,
    val endDate: String? = null,
    val siteAddress: String? = null,
    val siteCity: String? = null,
    val siteState: String? = null,
    val siteStateCode: String? = null,
    val sitePinCode: String? = null,
    val version: Int? = null,
)

data class JobRoleInput(
    val code: String,
    val name: String,
    val billRatePaise: Long,
    val costRatePaise: Long,
    val nightAllowancePaise: Long,
    val otherAllowancePaise: Long,
    val active: Boolean,
    val version: Int? = null,
)

data class PlacementInput(
    val employeeId: String,
    val projectId: String,
    val jobRoleId: String,
    val startDate: String,
    val endDate: String? = null,
    val supervisorId: String? = null,
    val billRatePaise: Long? = null,
    val costRatePaise: Long? = null,
    val nightAllowancePaise: Long? = null,
    val otherAllowancePaise: Long? = null,
    val defaultNightShift: Boolean = false,
    val weeklyOffDays: List<Int> = emptyList(),
    val version: Int? = null,
)

data class UploadInput(
    val fileName: String,
    val contentType: String,
    val sizeBytes: Int,
    val kind: String = "IMPORT",
)

data class UploadTicket(
    val fileId: String,
    val uploadUrl: String,
    val expiresAt: String,
)

data class ImportRowResult(
    val rowNo: Int,
    val action: String,
    val errors: List<FieldError> = emptyList(),
)

data class ImportPreview(
    val batchId: String,
    val rows: List<ImportRowResult>,
    val createCount: Int,
    val updateCount: Int,
    val skipCount: Int,
)

data class SetupFormState(
    val kind: SetupFormKind,
    val values: Map<String, String> = emptyMap(),
    val fieldErrors: Map<String, String> = emptyMap(),
    val formError: String? = null,
    val requestId: String? = null,
    val submitting: Boolean = false,
    val saved: Boolean = false,
) {
    fun withValue(field: String, value: String): SetupFormState =
        copy(
            values = values + (field to value),
            fieldErrors = fieldErrors - field,
        )

    fun errorFor(field: String): String? = fieldErrors[field]

    fun hasError(field: String): Boolean = fieldErrors.containsKey(field)

    fun applyServerError(error: ApiException): SetupFormState {
        val mapped = linkedMapOf<String, String>()
        for (field in error.fields) {
            val key = serverFieldKey(field.path)
            val prior = mapped[key]
            mapped[key] = if (prior.isNullOrBlank()) {
                field.message
            } else {
                "$prior ${field.message}"
            }
        }
        return copy(
            fieldErrors = mapped,
            formError = error.message,
            requestId = error.requestId,
            submitting = false,
            saved = false,
        )
    }

    fun clearErrors(): SetupFormState =
        copy(fieldErrors = emptyMap(), formError = null, requestId = null)

    companion object {
        fun forKind(
            kind: SetupFormKind,
            initialValues: Map<String, String> = emptyMap(),
        ): SetupFormState = SetupFormState(kind = kind, values = initialValues)

        fun serverFieldKey(path: String): String {
            val withoutIndexes = path.replace(Regex("\\[\\d+]"), "")
            return withoutIndexes.substringAfterLast('.').ifBlank { path }
        }
    }
}

data class SetupScreenState(
    val section: SetupSection,
    val readOnly: Boolean,
    val showWriteActions: Boolean,
    val denied: Boolean = false,
    val form: SetupFormState? = null,
) {
    fun fieldError(field: String): String? = form?.errorFor(field)

    val formError: String?
        get() = form?.formError

    companion object {
        fun forSection(section: SetupSection, access: SetupAccess): SetupScreenState =
            SetupScreenState(
                section = section,
                readOnly = access.readOnly || !access.canWrite,
                showWriteActions = access.canWrite && !access.readOnly,
            )

        fun forForm(
            kind: SetupFormKind,
            access: SetupAccess,
            form: SetupFormState,
        ): SetupScreenState =
            SetupScreenState(
                section = kind.section,
                readOnly = access.readOnly || !access.canWrite,
                showWriteActions = access.canWrite && !access.readOnly,
                denied = !access.canWrite,
                form = form,
            )
    }
}

object PaiseFormat {
    fun parseInrToPaise(input: String): Long? {
        val text = input.trim().replace(",", "")
        if (!Regex("^\\d+(\\.\\d{1,2})?$").matches(text)) return null
        val parts = text.split(".")
        val rupees = parts[0].toLongOrNull() ?: return null
        val frac = parts.getOrNull(1).orEmpty().padEnd(2, '0').take(2)
        val paise = frac.toLongOrNull() ?: 0
        return Math.addExact(Math.multiplyExact(rupees, 100L), paise)
    }

    fun formatInr(paise: Long): String {
        val negative = paise < 0
        val abs = kotlin.math.abs(paise)
        val rupees = abs / 100
        val fraction = (abs % 100).toString().padStart(2, '0')
        val prefix = if (negative) "-" else ""
        return "$prefix$rupees.$fraction"
    }
}
