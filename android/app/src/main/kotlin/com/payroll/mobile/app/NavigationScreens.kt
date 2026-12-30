package com.payroll.mobile.app

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.payroll.mobile.designsystem.LocalPayrollStrings
import com.payroll.mobile.designsystem.PayrollPalette
import com.payroll.mobile.designsystem.PayrollTopBar
import com.payroll.mobile.designsystem.payrollButtonTarget
import com.payroll.mobile.designsystem.payrollTalkBack
import com.payroll.mobile.designsystem.toolsTab
import com.payroll.mobile.feature.chat.ToolGroup

/** Tools tab: prototype two-column tile grid filtered to the signed-in role. */
@Composable
fun ToolsTabScreen(
    groups: List<ToolGroup>,
    onToolSelected: (String) -> Unit,
) {
    val strings = LocalPayrollStrings.current
    Surface(
        modifier = Modifier.fillMaxSize(),
        color = PayrollPalette.ScreenBackground,
    ) {
        Column(modifier = Modifier.fillMaxSize()) {
            PayrollTopBar(title = strings.toolsTab)
            if (groups.isEmpty()) {
                Text(
                    text = strings.loadingTools,
                    style = MaterialTheme.typography.bodyLarge,
                    modifier = Modifier.padding(16.dp),
                )
            } else {
                LazyColumn(
                    modifier = Modifier
                        .fillMaxSize()
                        .padding(horizontal = 14.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    item { Text(text = " ", modifier = Modifier.padding(2.dp)) }
                    items(groups, key = { it.name }) { group ->
                        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            Text(
                                text = group.name,
                                style = MaterialTheme.typography.bodySmall,
                                color = PayrollPalette.TextMuted,
                                modifier = Modifier.padding(top = 4.dp),
                            )
                            group.tools.chunked(2).forEach { rowTools ->
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                                ) {
                                    rowTools.forEach { tool ->
                                        Surface(
                                            onClick = { onToolSelected(tool.id) },
                                            modifier = Modifier
                                                .weight(1f)
                                                .heightIn(min = 64.dp)
                                                .payrollButtonTarget()
                                                .payrollTalkBack(tool.title, role = Role.Button),
                                            shape = MaterialTheme.shapes.small,
                                            color = PayrollPalette.Surface,
                                            border = BorderStroke(1.dp, PayrollPalette.Divider),
                                        ) {
                                            Column(
                                                modifier = Modifier.padding(horizontal = 12.dp, vertical = 10.dp),
                                                verticalArrangement = Arrangement.spacedBy(2.dp),
                                            ) {
                                                Text(
                                                    text = tool.title,
                                                    fontWeight = FontWeight.SemiBold,
                                                    fontSize = 14.sp,
                                                    lineHeight = 18.sp,
                                                    color = PayrollPalette.TextPrimary,
                                                )
                                                if (tool.requiresStepUp) {
                                                    Text(
                                                        text = strings.needsIdentity,
                                                        color = PayrollPalette.Primary,
                                                        fontSize = 11.sp,
                                                        lineHeight = 14.sp,
                                                    )
                                                }
                                            }
                                        }
                                    }
                                    if (rowTools.size == 1) {
                                        Box(modifier = Modifier.weight(1f))
                                    }
                                }
                            }
                        }
                    }
                    item { Text(text = " ", modifier = Modifier.padding(8.dp)) }
                }
            }
        }
    }
}
