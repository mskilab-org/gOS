import React, { Component } from "react";
import PropTypes from "prop-types";
import { Alert, Button, Input, Space, Typography, Upload } from "antd";
import { withTranslation } from "react-i18next";
import { isPlausibleGdcToken } from "../../services/alignmentSources/GdcSliceAlignmentSource";

const GDC_PORTAL_URL = "https://portal.gdc.cancer.gov/";

// Asks the visitor for their own GDC token before controlled-access reads are requested.
export class GdcTokenPrompt extends Component {
  state = {
    value: "",
    invalid: false,
  };

  handleChange = (event) => {
    this.setState({ value: event.target.value, invalid: false });
  };

  // Reads the token file downloaded from the GDC portal; nothing is uploaded.
  handleFile = (file) => {
    const reader = new FileReader();
    reader.onload = () => this.submit(String(reader.result || ""));
    reader.readAsText(file);
    return false;
  };

  submit = (raw) => {
    const token = String(raw || "").trim();
    if (!isPlausibleGdcToken(token)) {
      this.setState({ invalid: true });
      return;
    }
    this.setState({ value: "", invalid: false });
    this.props.onSubmit(token);
  };

  render() {
    const { t } = this.props;
    const { value, invalid } = this.state;
    return (
      <Space
        direction="vertical"
        size="middle"
        style={{ padding: 16, maxWidth: 640 }}
      >
        <Typography.Text strong>
          {t("components.gdc-token-prompt.title")}
        </Typography.Text>
        <Typography.Text type="secondary">
          {t("components.gdc-token-prompt.description")}{" "}
          <a href={GDC_PORTAL_URL} target="_blank" rel="noopener noreferrer">
            {t("components.gdc-token-prompt.portal-link")}
          </a>
        </Typography.Text>
        <Space>
          <Input.Password
            aria-label={t("components.gdc-token-prompt.placeholder")}
            placeholder={t("components.gdc-token-prompt.placeholder")}
            value={value}
            onChange={this.handleChange}
            onPressEnter={() => this.submit(value)}
            autoComplete="off"
            style={{ width: 320 }}
          />
          <Button type="primary" onClick={() => this.submit(value)}>
            {t("components.gdc-token-prompt.submit")}
          </Button>
          <Upload
            accept=".txt,text/plain"
            showUploadList={false}
            beforeUpload={this.handleFile}
          >
            <Button>{t("components.gdc-token-prompt.load-file")}</Button>
          </Upload>
        </Space>
        {invalid && (
          <Alert
            type="error"
            showIcon
            message={t("components.gdc-token-prompt.invalid")}
          />
        )}
        <Typography.Text type="secondary">
          {t("components.gdc-token-prompt.privacy")}
        </Typography.Text>
      </Space>
    );
  }
}
GdcTokenPrompt.propTypes = {
  onSubmit: PropTypes.func.isRequired,
};

export default withTranslation("common")(GdcTokenPrompt);
